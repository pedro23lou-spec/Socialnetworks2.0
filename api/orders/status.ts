import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { dbGetOrderById, dbGetSettings, OrderRecord } from '../../server-lib/db.js';
import {
  formatServerError,
  getQueryParam,
  headerValue,
  parseBody,
  sanitizeInfinitePayHandle,
  sanitizeInfinitePayKey,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';
import { approveOrderAndDispatch } from '../../server-lib/smm.js';

function toPublicOrderView(order: OrderRecord) {
  return {
    id: order.id,
    pacote_id: order.pacote_id,
    pacote_nome: order.pacote_nome,
    pacote_categoria: order.pacote_categoria,
    quantidade: order.quantidade,
    valor: order.valor,
    cliente_instagram: order.cliente_instagram,
    payment_status: order.payment_status,
    smm_status: order.smm_status,
    smm_order_id: order.smm_order_id,
    status_pagamento: order.status_pagamento,
    status_smm: order.status_smm,
    order_id_fornecedor: order.order_id_fornecedor,
    smm_order_status: order.smm_order_status,
    data_hora: order.data_hora,
    updated_at: order.updated_at,
  };
}

/**
 * Verifies real payment confirmation against InfinitePay's official public payment_check API
 * when returning from checkout with `transaction_nsu` and `slug`.
 */
async function checkInfinitePayLivePayment(params: {
  handle: string;
  orderNsu: string;
  transactionNsu: string;
  slug: string;
  apiKey?: string;
}): Promise<{ paid: boolean; raw?: any }> {
  if (!params.handle || !params.orderNsu || !params.transactionNsu || !params.slug) {
    return { paid: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'SocialNetworksStatusCheck/2.0',
    };
    if (params.apiKey) {
      headers['X-Api-Key'] = params.apiKey;
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const resp = await fetch(
      'https://api.infinitepay.io/invoices/public/checkout/payment_check',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          handle: params.handle,
          order_nsu: params.orderNsu,
          transaction_nsu: params.transactionNsu,
          slug: params.slug,
        }),
        signal: controller.signal,
      }
    );

    const text = await resp.text();
    let data: any = null;
    try {
      data = text.trim() ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (resp.ok && data) {
      const paid =
        data.paid === true ||
        data.success === true && Number(data.paid_amount || 0) > 0 ||
        String(data.status || '').toLowerCase() === 'paid' ||
        String(data.status || '').toLowerCase() === 'approved';
      return { paid, raw: data };
    }
    return { paid: false, raw: data };
  } catch {
    return { paid: false };
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      paid: false,
      error: 'Método não permitido. Use GET ou POST.',
    });
  }

  try {
    const body = req.method === 'POST' ? parseBody(req.body) : {};
    const orderId = String(
      body.order_id ||
        body.orderId ||
        body.order_nsu ||
        body.transaction_id ||
        body.checkout_id ||
        getQueryParam(req, 'order_id') ||
        getQueryParam(req, 'orderId') ||
        getQueryParam(req, 'order_nsu') ||
        getQueryParam(req, 'transaction_id') ||
        getQueryParam(req, 'checkout_id') ||
        ''
    )
      .trim()
      .slice(0, 128);

    if (!orderId) {
      return sendJson(res, 400, {
        success: false,
        paid: false,
        status: 'ERROR',
        error: 'ID do pedido (order_id ou order_nsu) é obrigatório.',
      });
    }

    const auth = isRequestAuthenticatedAdmin(req);
    const lookup = await dbGetOrderById(orderId);
    let order = lookup.order;
    let driver = lookup.driver;

    // Optional return-URL live verification with InfinitePay's official payment_check endpoint
    const transactionNsu = String(
      body.transaction_nsu || getQueryParam(req, 'transaction_nsu') || ''
    )
      .trim()
      .slice(0, 128);
    const slug = String(
      body.slug || body.invoice_slug || getQueryParam(req, 'slug') || getQueryParam(req, 'invoice_slug') || ''
    )
      .trim()
      .slice(0, 128);

    if (order && order.payment_status !== 'approved' && transactionNsu && slug) {
      const { settings } = await dbGetSettings();
      const handle = sanitizeInfinitePayHandle(settings.infinitepay.handle, 'socialnetworks');
      const apiKey = sanitizeInfinitePayKey(
        process.env.INFINITEPAY_API_KEY ||
          settings.infinitepay.apiKey ||
          headerValue(req.headers, 'x-api-key')
      );

      const liveCheck = await checkInfinitePayLivePayment({
        handle,
        orderNsu: order.id,
        transactionNsu,
        slug,
        apiKey: apiKey || undefined,
      });

      if (liveCheck.paid) {
        const approved = await approveOrderAndDispatch({
          orderId: order.id,
          transactionId: transactionNsu,
          pixEndToEndId: transactionNsu,
          dispatchSmm: true,
        });
        if (approved.order) {
          order = approved.order;
          driver = approved.driver;
        }
      }
    }

    if (!order) {
      return sendJson(res, 404, {
        success: false,
        found: false,
        paid: false,
        status: 'NOT_FOUND',
        payment_status: 'pending',
        status_pagamento: 'Pendente',
        error: `Pedido #${orderId} não encontrado no banco de dados.`,
        storageDriver: driver,
      });
    }

    const isPaid = order.payment_status === 'approved';
    const isFailed = order.payment_status === 'failed';
    const viewOrder = auth.authenticated ? order : toPublicOrderView(order);

    return sendJson(res, 200, {
      success: true,
      found: true,
      paid: isPaid,
      status: isPaid ? 'PAID' : isFailed ? 'FAILED' : 'PENDING',
      payment_status: order.payment_status,
      smm_status: order.smm_status,
      smm_order_id: order.smm_order_id,
      status_pagamento: order.status_pagamento,
      status_smm: order.status_smm,
      order_id_fornecedor: order.order_id_fornecedor,
      message: isPaid
        ? order.smm_status === 'sent' ||
          order.smm_status === 'in_progress' ||
          order.smm_status === 'completed'
          ? 'Pagamento confirmado e entrega iniciada!'
          : 'Pagamento confirmado! Estamos processando o envio do seu pedido.'
        : isFailed
        ? 'Pagamento cancelado ou recusado.'
        : 'Aguardando confirmação do Pix pela instituição financeira.',
      order: viewOrder,
      pedido: viewOrder,
      storageDriver: driver,
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      paid: false,
      status: 'ERROR',
      error: `Erro interno ao consultar status do pedido: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
