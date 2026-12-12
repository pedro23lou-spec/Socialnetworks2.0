import { dbGetSettings, dbPatchOrder, dbUpsertOrder } from '../../server-lib/db.js';
import {
  buildNeutralInfinitePayDescription,
  formatInstagramTargetLink,
  formatServerError,
  headerValue,
  isValidInfinitePayCheckoutUrl,
  parseAmountInCents,
  parseBody,
  sanitizeInfinitePayHandle,
  sanitizeInfinitePayKey,
  sanitizeRedirectUrl,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';

const INFINITEPAY_CHECKOUT_ENDPOINTS = [
  'https://api.checkout.infinitepay.io/links',
  'https://api.infinitepay.io/invoices/public/checkout/links',
] as const;

function resolveTrustedOrigin(req: ServerlessReq): string {
  const protoHeader = headerValue(req.headers, 'x-forwarded-proto').split(',')[0].trim();
  const hostHeader = (
    headerValue(req.headers, 'x-forwarded-host') || headerValue(req.headers, 'host')
  )
    .split(',')[0]
    .trim();

  if (hostHeader && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(hostHeader)) {
    const scheme =
      protoHeader === 'http' || protoHeader === 'https'
        ? protoHeader
        : hostHeader.includes('localhost') || hostHeader.startsWith('127.')
        ? 'http'
        : 'https';
    return `${scheme}://${hostHeader}`;
  }

  const appUrl = sanitizeRedirectUrl(process.env.APP_URL);
  if (appUrl) {
    try {
      return new URL(appUrl).origin;
    } catch {
      // ignore
    }
  }

  return 'https://socialnetworks.vercel.app';
}

async function requestInfinitePayLink(
  endpoint: string,
  payload: Record<string, unknown>,
  apiKey: string
): Promise<{
  ok: boolean;
  status: number;
  url: string;
  checkoutId: string;
  transactionId: string;
  errorText: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'SocialNetworksCheckout/2.0',
  };
  if (apiKey) {
    headers['X-Api-Key'] = apiKey;
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await resp.text();
    let data: any = null;
    try {
      data = rawText.trim() ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        url: '',
        checkoutId: '',
        transactionId: '',
        errorText: formatServerError(data?.error || data?.message || data || rawText, `HTTP ${resp.status}`).slice(0, 220),
      };
    }

    const candidateUrl = String(
      data?.url ||
        data?.checkout_url ||
        data?.payment_url ||
        data?.link ||
        data?.data?.url ||
        data?.data?.checkout_url ||
        data?.data?.payment_url ||
        ''
    ).trim();

    return {
      ok: true,
      status: resp.status,
      url: candidateUrl,
      checkoutId: String(data?.slug || data?.checkout_id || data?.id || data?.data?.id || ''),
      transactionId: String(
        data?.transaction_id || data?.order_nsu || data?.nsu || data?.data?.transaction_id || ''
      ),
      errorText: '',
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      url: '',
      checkoutId: '',
      transactionId: '',
      errorText: String(err?.message || 'Timeout na comunicação com a InfinitePay').slice(0, 180),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      error: 'Método não permitido. Use POST.',
    });
  }

  try {
    const body = parseBody(req.body);
    if (!body || Object.keys(body).length === 0) {
      return sendJson(res, 400, {
        success: false,
        error: 'Dados do pedido são obrigatórios.',
      });
    }

    const parsedAmount = parseAmountInCents(body);
    if (!parsedAmount) {
      return sendJson(res, 400, {
        success: false,
        error: 'Valor do pacote inválido. Não é possível abrir o checkout sem um valor exato.',
      });
    }

    const { settings } = await dbGetSettings();

    const rawOrderId = String(body.order_id || body.order_nsu || body.external_id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    const orderId = rawOrderId || `INF-${Math.floor(100000 + Math.random() * 900000)}`;
    const orderKey = String(
      body.order_key || body.chave_pedido || `KEY-${orderId}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    )
      .trim()
      .slice(0, 128);

    const cleanHandle = sanitizeInfinitePayHandle(
      body.handle || settings.infinitepay.handle,
      'socialnetworks'
    );
    const cleanPackageName = String(body.package_name || body.pacote_nome || 'Pacote de Engajamento Social')
      .trim()
      .slice(0, 140);
    const cleanServiceId = String(body.service_id || body.serviceId || '101')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 32);
    const cleanPackageId = String(body.package_id || body.pacote_id || 'pkg')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    const cleanCategoria =
      body.pacote_categoria === 'curtidas' || body.pacote_categoria === 'views'
        ? body.pacote_categoria
        : 'seguidores';
    const cleanQuantity = Math.max(
      1,
      Math.min(10_000_000, Math.round(Number(body.quantity ?? body.quantidade) || 1))
    );

    const rawTarget =
      body.customer?.instagram ||
      body.cliente_instagram ||
      body.target ||
      body.customer?.name ||
      '';
    const formattedTarget = formatInstagramTargetLink(rawTarget);
    const cleanTarget = formattedTarget.display || String(rawTarget).trim().slice(0, 300);

    const rawWhatsapp = String(
      body.customer?.whatsappFormatted ||
        body.cliente_whatsapp ||
        body.customer?.whatsapp ||
        body.customer?.phone ||
        'Não informado'
    )
      .trim()
      .slice(0, 48);
    const cleanPhoneDigits = rawWhatsapp.replace(/\D/g, '').slice(0, 15);

    // Sanitize optional selected posts for Curtidas/Views split dispatch
    const rawSelectedPosts = Array.isArray(body.selected_posts) ? body.selected_posts : [];
    const validPostItems = rawSelectedPosts
      .filter((item: any) => Boolean(item && typeof item === 'object' && typeof item.url === 'string'))
      .map((item: any) => {
        try {
          const parsed = new URL(String(item.url).trim());
          const host = parsed.hostname.toLowerCase();
          const isIg =
            parsed.protocol === 'https:' &&
            (host === 'instagram.com' ||
              host.endsWith('.instagram.com') ||
              host === 'instagr.am' ||
              host.endsWith('.instagr.am'));
          if (!isIg) return null;
          return {
            url: parsed.toString(),
            thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail.trim().slice(0, 1000) : undefined,
            is_video: item.is_video !== undefined ? Boolean(item.is_video) : undefined,
          };
        } catch {
          return null;
        }
      })
      .filter((p: any): p is { url: string; thumbnail?: string; is_video?: boolean } => p !== null)
      .slice(0, 50);

    const cleanedSelectedPosts =
      validPostItems.length > 0
        ? validPostItems.map((post, idx) => {
            const baseQty = Math.floor(cleanQuantity / validPostItems.length);
            const remainder = cleanQuantity % validPostItems.length;
            return {
              url: post.url,
              quantity: Math.max(1, baseQty + (idx < remainder ? 1 : 0)),
              ...(post.thumbnail ? { thumbnail: post.thumbnail } : {}),
              ...(post.is_video !== undefined ? { is_video: post.is_video } : {}),
            };
          })
        : undefined;

    const rawInitialFollowers = body.initial_followers ?? body.customer?.followers_count;
    const parsedInitialFollowers =
      rawInitialFollowers !== undefined && rawInitialFollowers !== null && rawInitialFollowers !== ''
        ? Math.round(Number(rawInitialFollowers))
        : NaN;
    const initialFollowers =
      Number.isFinite(parsedInitialFollowers) &&
      parsedInitialFollowers >= 0 &&
      parsedInitialFollowers <= 2_000_000_000
        ? parsedInitialFollowers
        : undefined;

    // 1. Persist pending order in database BEFORE requesting checkout link
    const saved = await dbUpsertOrder({
      id: orderId,
      chave_pedido: orderKey,
      cliente_whatsapp: rawWhatsapp || 'Não informado',
      cliente_instagram: cleanTarget || '@cliente',
      pacote_id: cleanPackageId,
      pacote_nome: cleanPackageName,
      pacote_categoria: cleanCategoria,
      quantidade: cleanQuantity,
      valor: parsedAmount.amountReais,
      service_id: cleanServiceId,
      ...(cleanedSelectedPosts ? { selected_posts: cleanedSelectedPosts } : {}),
      ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
      payment_status: 'pending',
      smm_status: 'pending',
      checkout_id: orderId,
      transaction_id: orderId,
      data_hora: new Date().toLocaleString('pt-BR'),
    });

    const siteUrl = resolveTrustedOrigin(req);
    const redirectUrl = `${siteUrl}/sucesso?order_id=${encodeURIComponent(orderId)}`;
    const webhookUrl = siteUrl.startsWith('https://')
      ? `${siteUrl}/api/webhook/infinitepay`
      : undefined;

    const envApiKey = sanitizeInfinitePayKey(process.env.INFINITEPAY_API_KEY);
    const dbApiKey = sanitizeInfinitePayKey(settings.infinitepay.apiKey);
    const reqApiKey = sanitizeInfinitePayKey(
      headerValue(req.headers, 'x-api-key') ||
        headerValue(req.headers, 'authorization') ||
        body.apiKey
    );
    const effectiveApiKey = envApiKey || dbApiKey || reqApiKey;

    const neutralInfinitePayDescription = buildNeutralInfinitePayDescription(
      cleanPackageId,
      orderId,
      settings.packages
    );

    const fullPayload: Record<string, unknown> = {
      handle: cleanHandle,
      order_nsu: orderId,
      redirect_url: redirectUrl,
      ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
      items: [
        {
          quantity: 1,
          price: parsedAmount.amountCents,
          description: neutralInfinitePayDescription,
        },
      ],
      metadata: {
        order_id: orderId,
        service_id: cleanServiceId,
        package_id: cleanPackageId,
        package_name: neutralInfinitePayDescription,
        whatsapp: cleanPhoneDigits,
        quantity: cleanQuantity,
        ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
      },
    };

    const minimalPayload: Record<string, unknown> = {
      handle: cleanHandle,
      order_nsu: orderId,
      redirect_url: redirectUrl,
      ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
      items: [
        {
          quantity: 1,
          price: parsedAmount.amountCents,
          description: neutralInfinitePayDescription,
        },
      ],
    };

    let checkoutUrl = '';
    let checkoutId = '';
    let transactionId = '';
    let lastError = '';

    const keyAttempts = effectiveApiKey ? [effectiveApiKey, ''] : [''];

    outer: for (const endpoint of INFINITEPAY_CHECKOUT_ENDPOINTS) {
      for (const keyToUse of keyAttempts) {
        const attempt = await requestInfinitePayLink(endpoint, fullPayload, keyToUse);
        if (attempt.ok && isValidInfinitePayCheckoutUrl(attempt.url, cleanHandle)) {
          checkoutUrl = attempt.url;
          checkoutId = attempt.checkoutId;
          transactionId = attempt.transactionId;
          break outer;
        }

        lastError = attempt.errorText || `Status ${attempt.status}`;

        if (attempt.status === 400 || attempt.status === 422) {
          const minAttempt = await requestInfinitePayLink(endpoint, minimalPayload, keyToUse);
          if (minAttempt.ok && isValidInfinitePayCheckoutUrl(minAttempt.url, cleanHandle)) {
            checkoutUrl = minAttempt.url;
            checkoutId = minAttempt.checkoutId;
            transactionId = minAttempt.transactionId;
            break outer;
          }
          lastError = minAttempt.errorText || lastError;
        }
      }
    }

    // Never fall back to bare static link (https://link.infinitepay.io/<handle>)
    if (!checkoutUrl || !isValidInfinitePayCheckoutUrl(checkoutUrl, cleanHandle)) {
      const formattedPrice = parsedAmount.amountReais.toFixed(2).replace('.', ',');
      return sendJson(res, 502, {
        success: false,
        code: 'CHECKOUT_LINK_FAILED',
        order_id: orderId,
        order: saved.order,
        amount_cents: parsedAmount.amountCents,
        storageDriver: saved.driver,
        error: `Não foi possível gerar o link de pagamento com valor exato (R$ ${formattedPrice}) na InfinitePay. Tente novamente em instantes.`,
        detail: lastError || 'Resposta sem URL de checkout válida.',
      });
    }

    // 2. Persist generated checkout_url & identifiers on the saved DB order
    const patched = await dbPatchOrder(orderId, {
      checkout_url: checkoutUrl,
      checkout_id: checkoutId || orderId,
      transaction_id: transactionId || orderId,
    });

    return sendJson(res, 200, {
      success: true,
      order_id: orderId,
      order_nsu: orderId,
      checkout_id: checkoutId || orderId,
      transaction_id: transactionId || orderId,
      checkout_url: checkoutUrl,
      url: checkoutUrl,
      handle: cleanHandle,
      amount: parsedAmount.amountReais,
      amount_cents: parsedAmount.amountCents,
      redirect_url: redirectUrl,
      order: patched.order || saved.order,
      pedido: patched.order || saved.order,
      storageDriver: patched.driver,
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno ao iniciar checkout: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
