import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { dbGetOrderById, dbPatchOrder, OrderRecord } from '../../server-lib/db.js';
import {
  formatServerError,
  getQueryParam,
  parseBody,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';

function extractOrderId(req: ServerlessReq): string {
  const fromParams = req.params?.id ? String(req.params.id).trim() : '';
  if (fromParams) return fromParams.slice(0, 128);

  const fromQuery = getQueryParam(req, 'id') || getQueryParam(req, 'order_id');
  if (fromQuery) return fromQuery.slice(0, 128);

  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const segments = parsed.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1];
      if (last && last !== 'orders' && last !== 'pedidos') {
        return decodeURIComponent(last).slice(0, 128);
      }
    } catch {
      // ignore
    }
  }
  return '';
}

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

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  const orderId = extractOrderId(req);
  if (!orderId) {
    return sendJson(res, 400, {
      success: false,
      error: 'ID do pedido é obrigatório.',
    });
  }

  const auth = isRequestAuthenticatedAdmin(req);

  if (req.method === 'GET') {
    try {
      const { order, driver } = await dbGetOrderById(orderId);
      if (!order) {
        return sendJson(res, 404, {
          success: false,
          error: `Pedido #${orderId} não encontrado.`,
          storageDriver: driver,
        });
      }

      const payloadOrder = auth.authenticated ? order : toPublicOrderView(order);
      return sendJson(res, 200, {
        success: true,
        paid: order.payment_status === 'approved',
        payment_status: order.payment_status,
        smm_status: order.smm_status,
        order: payloadOrder,
        pedido: payloadOrder,
        storageDriver: driver,
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao consultar pedido no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    if (!auth.authenticated) {
      return sendJson(res, 401, {
        success: false,
        requiresReauth: true,
        error: 'Autenticação de administrador necessária para atualizar pedidos.',
      });
    }

    try {
      const body = parseBody(req.body);
      const allowedUpdates: Partial<OrderRecord> = {};

      if (body.payment_status !== undefined) allowedUpdates.payment_status = body.payment_status;
      if (body.status_pagamento !== undefined) allowedUpdates.status_pagamento = body.status_pagamento;
      if (body.smm_status !== undefined) allowedUpdates.smm_status = body.smm_status;
      if (body.status_smm !== undefined) allowedUpdates.status_smm = body.status_smm;
      if (body.smm_order_id !== undefined) allowedUpdates.smm_order_id = String(body.smm_order_id);
      if (body.order_id_fornecedor !== undefined) {
        allowedUpdates.smm_order_id = String(body.order_id_fornecedor);
      }
      if (body.smm_error !== undefined) allowedUpdates.smm_error = String(body.smm_error);
      if (body.mensagem_erro !== undefined) allowedUpdates.smm_error = String(body.mensagem_erro);
      if (body.smm_order_status !== undefined) {
        allowedUpdates.smm_order_status = String(body.smm_order_status);
      }
      if (body.smm_start_count !== undefined) allowedUpdates.smm_start_count = body.smm_start_count;
      if (body.smm_remains !== undefined) allowedUpdates.smm_remains = body.smm_remains;
      if (body.smm_last_checked !== undefined) {
        allowedUpdates.smm_last_checked = String(body.smm_last_checked);
      }
      if (body.smm_response_log !== undefined) {
        allowedUpdates.smm_response_log = String(body.smm_response_log);
      }
      if (body.pix_end_to_end_id !== undefined) {
        allowedUpdates.pix_end_to_end_id = String(body.pix_end_to_end_id);
      }
      if (body.service_id !== undefined) allowedUpdates.service_id = String(body.service_id);
      if (body.checkout_url !== undefined) allowedUpdates.checkout_url = String(body.checkout_url);
      if (body.checkout_id !== undefined) allowedUpdates.checkout_id = String(body.checkout_id);
      if (body.transaction_id !== undefined) {
        allowedUpdates.transaction_id = String(body.transaction_id);
      }

      const { order, driver } = await dbPatchOrder(
        orderId,
        allowedUpdates,
        body.fallbackOrder && typeof body.fallbackOrder === 'object' ? body.fallbackOrder : undefined
      );

      if (!order) {
        return sendJson(res, 404, {
          success: false,
          error: `Pedido #${orderId} não encontrado para atualização.`,
          storageDriver: driver,
        });
      }

      return sendJson(res, 200, {
        success: true,
        order,
        pedido: order,
        storageDriver: driver,
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao atualizar pedido no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  return sendJson(res, 405, {
    success: false,
    error: 'Método não permitido. Use GET ou PATCH.',
  });
}
