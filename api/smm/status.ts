import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import {
  dbGetOrderById,
  dbListOrders,
  dbPatchOrder,
  getActiveStorageDriver,
  toLegacySmmStatus,
} from '../../server-lib/db.js';
import {
  formatServerError,
  getQueryParam,
  parseBody,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../../server-lib/http.js';
import { fetchUpMidiasOrderStatus } from '../../server-lib/smm.js';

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

  const auth = isRequestAuthenticatedAdmin(req);
  if (!auth.authenticated) {
    return sendJson(res, 401, {
      success: false,
      requiresReauth: true,
      error: 'Sessão de administrador expirada. Faça login novamente em /adm.',
    });
  }

  try {
    const body = parseBody(req.body);
    const mode = getQueryParam(req, 'mode') || String(body.mode || '').trim().toLowerCase();
    const overrides = {
      apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
    };

    // Batch sync mode (/api/smm/sync-all rewritten to /api/smm/status?mode=sync-all)
    if (mode === 'sync-all') {
      const { orders, driver } = await dbListOrders();
      const targets = orders.filter(
        (o) =>
          o.smm_order_id &&
          o.smm_status !== 'completed' &&
          o.smm_status !== 'canceled'
      );

      let totalUpdated = 0;
      const checkedAt = new Date().toLocaleString('pt-BR');

      for (const order of targets.slice(0, 25)) {
        const statusRes = await fetchUpMidiasOrderStatus({
          smmOrderId: order.smm_order_id!,
          overrides,
        });
        if (statusRes.success && statusRes.smmStatus) {
          await dbPatchOrder(order.id, {
            smm_status: statusRes.smmStatus,
            smm_order_status: statusRes.rawStatus || order.smm_order_status,
            smm_start_count: statusRes.startCount ?? order.smm_start_count,
            smm_remains: statusRes.remains ?? order.smm_remains,
            smm_last_checked: checkedAt,
            smm_response_log: statusRes.raw ? JSON.stringify(statusRes.raw) : order.smm_response_log,
          });
          totalUpdated += 1;
        }
      }

      const refreshed = await dbListOrders();
      return sendJson(res, 200, {
        success: true,
        totalChecked: targets.length,
        totalUpdated,
        pedidos: refreshed.orders,
        orders: refreshed.orders,
        storageDriver: driver,
      });
    }

    // Single order status check
    const localOrderId = String(body.localOrderId || body.local_order_id || '').trim().slice(0, 80);
    let smmOrderId = String(body.orderId || body.smm_order_id || '').trim().slice(0, 80);

    if (!smmOrderId && localOrderId) {
      const found = await dbGetOrderById(localOrderId);
      smmOrderId = found.order?.smm_order_id || '';
    }

    if (!smmOrderId) {
      return sendJson(res, 400, {
        success: false,
        error: 'Informe o ID da ordem na Up Mídias para consultar o status.',
      });
    }

    const statusRes = await fetchUpMidiasOrderStatus({ smmOrderId, overrides });
    if (!statusRes.success || !statusRes.smmStatus) {
      return sendJson(res, statusRes.httpStatus || 400, {
        success: false,
        error: statusRes.error || 'Não foi possível consultar o status da ordem na Up Mídias.',
      });
    }

    let updatedOrder = null;
    if (localOrderId) {
      const patched = await dbPatchOrder(localOrderId, {
        smm_status: statusRes.smmStatus,
        smm_order_status: statusRes.rawStatus,
        smm_start_count: statusRes.startCount,
        smm_remains: statusRes.remains,
        smm_last_checked: new Date().toLocaleString('pt-BR'),
        smm_response_log: statusRes.raw ? JSON.stringify(statusRes.raw) : undefined,
      });
      updatedOrder = patched.order;
    }

    return sendJson(res, 200, {
      success: true,
      smm_status: statusRes.smmStatus,
      status_smm: toLegacySmmStatus(statusRes.smmStatus),
      raw_status: statusRes.rawStatus,
      start_count: statusRes.startCount,
      remains: statusRes.remains,
      order: updatedOrder,
      pedido: updatedOrder,
      storageDriver: getActiveStorageDriver(),
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno ao consultar status Up Mídias: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
