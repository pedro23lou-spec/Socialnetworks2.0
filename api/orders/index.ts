import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { dbListOrders, dbUpsertOrder } from '../../server-lib/db.js';
import {
  formatInstagramTargetLink,
  formatServerError,
  parseBody,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  // GET /api/orders — Admin order history list
  if (req.method === 'GET') {
    const auth = isRequestAuthenticatedAdmin(req);
    if (!auth.authenticated) {
      return sendJson(res, 401, {
        success: false,
        requiresReauth: true,
        error: 'Autenticação de administrador necessária para listar pedidos.',
      });
    }

    try {
      const { orders, driver, dbConnected, dbWarning } = await dbListOrders();
      return sendJson(res, 200, {
        success: true,
        orders,
        pedidos: orders,
        total: orders.length,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao listar pedidos no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  // POST /api/orders — Save a pending order (public checkout forces payment_status = "pending")
  if (req.method === 'POST') {
    try {
      const body = parseBody(req.body);
      const auth = isRequestAuthenticatedAdmin(req);

      const rawId = String(body.id || body.order_id || '')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64);
      const id = rawId || `INF-${Math.floor(100000 + Math.random() * 900000)}`;
      const formatted = formatInstagramTargetLink(body.cliente_instagram || body.target || '');

      const rawInitialFollowers = body.initial_followers;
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

      const sanitizeIgTargets = (rawList: unknown, totalQty: number) => {
        const items = Array.isArray(rawList) ? rawList : [];
        const valid = items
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
                thumbnail:
                  typeof item.thumbnail === 'string' ? item.thumbnail.trim().slice(0, 1000) : undefined,
                is_video: item.is_video !== undefined ? Boolean(item.is_video) : undefined,
              };
            } catch {
              return null;
            }
          })
          .filter((p: any): p is { url: string; thumbnail?: string; is_video?: boolean } => p !== null)
          .slice(0, 50);
        if (valid.length === 0) return undefined;
        const safeQty = Math.max(1, Math.round(Number(totalQty) || 1));
        const base = Math.floor(safeQty / valid.length);
        const rem = safeQty % valid.length;
        return valid.map((p, idx) => ({
          url: p.url,
          quantity: Math.max(1, base + (idx < rem ? 1 : 0)),
          ...(p.thumbnail ? { thumbnail: p.thumbnail } : {}),
          ...(p.is_video !== undefined ? { is_video: p.is_video } : {}),
        }));
      };

      const cleanQty = Math.max(0, Math.round(Number(body.quantidade) || 0));
      const cleanSelectedPosts = sanitizeIgTargets(body.selected_posts, cleanQty || 1);
      const bumpEnabled = body.bump_enabled === true;
      const bumpQty = Math.max(0, Math.min(10_000_000, Math.round(Number(body.bump_quantity) || 0)));
      const bumpPrice = Math.max(0, Math.min(100_000, Number(Number(body.bump_price || 0).toFixed(2))));
      const bumpTargets = bumpEnabled ? sanitizeIgTargets(body.bump_targets, bumpQty || 1) : undefined;

      const payload: Record<string, any> = {
        id,
        chave_pedido: String(
          body.chave_pedido || `KEY-${id}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        ).slice(0, 128),
        cliente_whatsapp: String(body.cliente_whatsapp || 'Não informado').slice(0, 48),
        cliente_instagram: formatted.display || String(body.cliente_instagram || '@cliente').slice(0, 500),
        pacote_id: String(body.pacote_id || 'pkg-default').slice(0, 64),
        pacote_nome: String(body.pacote_nome || 'Pacote de Engajamento').slice(0, 200),
        pacote_categoria:
          body.pacote_categoria === 'curtidas' || body.pacote_categoria === 'views'
            ? body.pacote_categoria
            : 'seguidores',
        quantidade: cleanQty,
        valor: Math.max(0, Number(body.valor) || 0),
        service_id: body.service_id ? String(body.service_id).slice(0, 32) : undefined,
        ...(cleanSelectedPosts ? { selected_posts: cleanSelectedPosts } : {}),
        ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
        ...(bumpEnabled
          ? {
              bump_enabled: true,
              bump_type: body.bump_type === 'views' ? 'views' : 'curtidas',
              bump_quantity: bumpQty,
              bump_price: Number.isFinite(bumpPrice) ? bumpPrice : 0,
              ...(body.bump_service_id
                ? {
                    bump_service_id: String(body.bump_service_id)
                      .replace(/[^a-zA-Z0-9_-]/g, '')
                      .slice(0, 32),
                  }
                : {}),
              ...(bumpTargets ? { bump_targets: bumpTargets } : {}),
            }
          : {}),
        checkout_id: body.checkout_id ? String(body.checkout_id).slice(0, 128) : id,
        transaction_id: body.transaction_id ? String(body.transaction_id).slice(0, 128) : id,
        checkout_url: body.checkout_url ? String(body.checkout_url).slice(0, 2048) : undefined,
        data_hora: String(body.data_hora || new Date().toLocaleString('pt-BR')).slice(0, 64),
        // Security: unauthenticated storefront callers can NEVER forge an approved payment
        payment_status: auth.authenticated ? (body.payment_status ?? body.status_pagamento ?? 'pending') : 'pending',
        smm_status: auth.authenticated ? (body.smm_status ?? body.status_smm ?? 'pending') : 'pending',
      };

      const { order, driver, dbConnected, dbWarning } = await dbUpsertOrder(payload as any);
      return sendJson(res, 201, {
        success: true,
        order,
        pedido: order,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao salvar pedido no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  return sendJson(res, 405, {
    success: false,
    error: 'Método não permitido. Use GET ou POST.',
  });
}
