import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { formatServerError, parseBody, sendJson, ServerlessReq, ServerlessRes } from '../../server-lib/http.js';
import { approveOrderAndDispatch } from '../../server-lib/smm.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      paid: false,
      error: 'Método não permitido. Use POST.',
    });
  }

  const auth = isRequestAuthenticatedAdmin(req);
  if (!auth.authenticated) {
    return sendJson(res, 401, {
      success: false,
      paid: false,
      requiresReauth: true,
      error: 'Sessão de administrador expirada. Faça login novamente em /adm para aprovar pedidos.',
    });
  }

  try {
    const body = parseBody(req.body);
    const orderId = String(body.orderId || body.order_id || body.id || '')
      .trim()
      .slice(0, 80);

    if (!orderId) {
      return sendJson(res, 400, {
        success: false,
        paid: false,
        error: 'ID do pedido (orderId) é obrigatório para aprovar o Pix.',
      });
    }

    const smmConfig = body.smmConfig && typeof body.smmConfig === 'object' ? body.smmConfig : {};
    const result = await approveOrderAndDispatch({
      orderId,
      pixEndToEndId: typeof body.pixEndToEndId === 'string' ? body.pixEndToEndId : undefined,
      transactionId: typeof body.transactionId === 'string' ? body.transactionId : undefined,
      serviceId: body.serviceId ?? body.service_id,
      orderSnapshot: body.order && typeof body.order === 'object' ? body.order : undefined,
      dispatchSmm: body.dispatchSmm !== false && smmConfig.enabled !== false,
      smmOverrides: {
        apiUrl: typeof smmConfig.apiUrl === 'string' ? smmConfig.apiUrl : undefined,
        apiKey: typeof smmConfig.apiKey === 'string' ? smmConfig.apiKey : undefined,
        enabled: smmConfig.enabled !== undefined ? Boolean(smmConfig.enabled) : undefined,
      },
    });

    if (!result.found || !result.order) {
      return sendJson(res, 404, {
        success: false,
        paid: false,
        error: result.message,
        storageDriver: result.driver,
      });
    }

    const order = result.order;
    return sendJson(res, 200, {
      success: true,
      paid: true,
      payment_approved: true,
      duplicate_prevented: result.duplicatePrevented,
      status: 'PAID',
      // Canonical fields
      payment_status: order.payment_status,
      smm_status: order.smm_status,
      smm_order_id: order.smm_order_id,
      smm_error: order.smm_error,
      // Legacy UI-compatible fields
      status_pagamento: order.status_pagamento,
      status_smm: order.status_smm,
      order_id_fornecedor: order.order_id_fornecedor,
      mensagem_erro: order.mensagem_erro,
      smm_response_log: order.smm_response_log,
      pix_end_to_end_id: order.pix_end_to_end_id,
      message: result.message,
      order,
      pedido: order,
      storageDriver: result.driver,
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      paid: false,
      error: `Erro interno ao aprovar pedido: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
