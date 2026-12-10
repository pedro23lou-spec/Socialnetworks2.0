import { dbGetOrderById, dbGetSettings, dbPatchOrder } from '../../server-lib/db.js';
import {
  constantTimeEquals,
  formatServerError,
  getQueryParam,
  headerValue,
  parseBody,
  sanitizeInfinitePayKey,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';
import { approveOrderAndDispatch } from '../../server-lib/smm.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, {
      success: false,
      error: 'Método não permitido. Use POST ou GET.',
    });
  }

  try {
    const { settings } = await dbGetSettings();
    const configuredSecret = sanitizeInfinitePayKey(
      process.env.INFINITEPAY_WEBHOOK_SECRET || settings.infinitepay.webhookSecret || ''
    );

    if (configuredSecret) {
      const supplied = String(
        headerValue(req.headers, 'x-webhook-secret') ||
          headerValue(req.headers, 'x-infinitepay-secret') ||
          headerValue(req.headers, 'authorization').replace(/^Bearer\s+/i, '') ||
          getQueryParam(req, 'secret') ||
          ''
      ).trim();

      if (!constantTimeEquals(supplied, configuredSecret)) {
        return sendJson(res, 401, {
          success: false,
          error: 'Assinatura do webhook inválida ou ausente.',
        });
      }
    }

    const payload = req.method === 'GET' ? req.query || {} : parseBody(req.body);
    const orderId = String(
      payload.order_nsu ||
        payload.order_id ||
        payload.orderId ||
        payload.external_id ||
        payload.metadata?.order_id ||
        payload.data?.order_nsu ||
        payload.data?.metadata?.order_id ||
        payload.data?.order_id ||
        payload.data?.external_id ||
        payload.invoice_slug ||
        payload.slug ||
        payload.transaction_nsu ||
        getQueryParam(req, 'order_nsu') ||
        getQueryParam(req, 'order_id') ||
        ''
    )
      .trim()
      .slice(0, 80);

    const transactionId = String(
      payload.transaction_nsu ||
        payload.transaction_id ||
        payload.data?.transaction_id ||
        getQueryParam(req, 'transaction_nsu') ||
        ''
    )
      .trim()
      .slice(0, 128);

    const rawStatus = String(
      payload.status ||
        payload.event ||
        payload.data?.status ||
        payload.type ||
        getQueryParam(req, 'status') ||
        ''
    )
      .trim()
      .toLowerCase();

    // InfinitePay official webhook calls POST with `order_nsu` + `transaction_nsu` + `paid_amount` on paid checkout
    const hasPaidAmount = Number(payload.paid_amount || 0) > 0 && Boolean(payload.transaction_nsu || payload.invoice_slug);

    const isApproved =
      hasPaidAmount ||
      rawStatus === 'approved' ||
      rawStatus === 'paid' ||
      rawStatus === 'pix.received' ||
      rawStatus === 'completed' ||
      rawStatus.includes('paid') ||
      rawStatus.includes('approved') ||
      payload.paid === true ||
      payload.event === 'pix.received' ||
      payload.event === 'payment.paid' ||
      payload.type === 'transaction.approved' ||
      payload.data?.status === 'paid';

    const isFailed =
      rawStatus === 'canceled' ||
      rawStatus === 'cancelled' ||
      rawStatus === 'refused' ||
      rawStatus === 'failed' ||
      rawStatus === 'expired';

    if (!orderId) {
      return sendJson(res, 200, {
        success: true,
        received: true,
        message: 'Evento de webhook recebido sem identificador de pedido.',
      });
    }

    if (isApproved) {
      const result = await approveOrderAndDispatch({
        orderId,
        transactionId: transactionId || undefined,
        pixEndToEndId:
          typeof payload.pix_end_to_end_id === 'string'
            ? payload.pix_end_to_end_id
            : transactionId || undefined,
        dispatchSmm: true,
      });

      if (!result.found || !result.order) {
        return sendJson(res, 200, {
          success: true,
          received: true,
          order_id: orderId,
          payment_status: 'approved',
          message: 'Webhook recebido, pedido ainda não registrado no banco.',
          storageDriver: result.driver,
        });
      }

      return sendJson(res, 200, {
        success: true,
        received: true,
        paid: true,
        payment_approved: true,
        duplicate_prevented: result.duplicatePrevented,
        order_id: result.order.id,
        payment_status: result.order.payment_status,
        smm_status: result.order.smm_status,
        smm_order_id: result.order.smm_order_id,
        smm_error: result.order.smm_error,
        status_pagamento: result.order.status_pagamento,
        status_smm: result.order.status_smm,
        order_id_fornecedor: result.order.order_id_fornecedor,
        mensagem_erro: result.order.mensagem_erro,
        pedido: result.order,
        order: result.order,
        message: result.message,
        storageDriver: result.driver,
      });
    }

    if (isFailed) {
      const lookup = await dbGetOrderById(orderId);
      if (lookup.order && lookup.order.payment_status !== 'approved') {
        const patched = await dbPatchOrder(lookup.order.id, {
          payment_status: 'failed',
          status_pagamento: 'Recusado',
        });
        return sendJson(res, 200, {
          success: true,
          received: true,
          order_id: orderId,
          payment_status: 'failed',
          status_pagamento: 'Recusado',
          pedido: patched.order,
          message: 'Pagamento marcado como Falha / Cancelado.',
          storageDriver: patched.driver,
        });
      }
    }

    return sendJson(res, 200, {
      success: true,
      received: true,
      order_id: orderId,
      raw_status: rawStatus || 'received',
      message: 'Webhook recebido e registrado.',
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno ao processar webhook: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
