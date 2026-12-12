import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { dbGetOrderById, dbPatchOrder, getActiveStorageDriver } from '../../server-lib/db.js';
import { formatServerError, parseBody, sendJson, ServerlessReq, ServerlessRes } from '../../server-lib/http.js';
import { dispatchOrderToSmmProvider } from '../../server-lib/smm.js';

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
    const localOrderId = String(body.localOrderId || body.orderId || body.order_id || '')
      .trim()
      .slice(0, 80);
    const forceResend = body.force === true;

    let existingOrder = null;
    if (localOrderId) {
      const lookup = await dbGetOrderById(localOrderId);
      existingOrder = lookup.order;

      // Prevent accidental duplicate SMM order if smm_order_id already exists
      if (existingOrder?.smm_order_id && !forceResend) {
        return sendJson(res, 200, {
          success: true,
          duplicate_prevented: true,
          order: existingOrder.smm_order_id,
          smm_order_id: existingOrder.smm_order_id,
          smm_status: existingOrder.smm_status,
          payment_status: existingOrder.payment_status,
          pedido: existingOrder,
          message: `Ordem #${existingOrder.smm_order_id} já foi enviada anteriormente para a Up Mídias (duplicidade evitada).`,
          storageDriver: lookup.driver,
        });
      }
    }

    const service =
      body.service ??
      body.service_id ??
      existingOrder?.service_id ??
      (existingOrder?.pacote_categoria === 'seguidores' ? '101' : '102');
    const link = body.link ?? existingOrder?.cliente_instagram ?? '';
    const quantity = Number(body.quantity ?? existingOrder?.quantidade ?? 0);
    const selectedPosts = Array.isArray(body.selected_posts)
      ? body.selected_posts
      : existingOrder?.selected_posts;

    const dispatch = await dispatchOrderToSmmProvider({
      service,
      targetLink: link,
      totalQuantity: quantity,
      selectedPosts,
      overrides: {
        apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      },
    });

    if (dispatch.success && dispatch.smmOrderId) {
      let updatedOrder = existingOrder;
      if (localOrderId) {
        const patched = await dbPatchOrder(
          localOrderId,
          {
            service_id: String(service),
            smm_status: dispatch.smmStatus,
            smm_order_id: dispatch.smmOrderId,
            smm_order_status: dispatch.smmStatus === 'partial' ? 'Partial' : 'In progress',
            smm_error: dispatch.error || '',
            smm_response_log: JSON.stringify(dispatch.raw),
          },
          body.orderSnapshot
        );
        updatedOrder = patched.order;
      }

      return sendJson(res, 200, {
        success: true,
        order: dispatch.smmOrderId,
        smm_order_id: dispatch.smmOrderId,
        smm_status: dispatch.smmStatus,
        pedido: updatedOrder,
        raw: dispatch.raw,
        storageDriver: getActiveStorageDriver(),
      });
    }

    // Failure: NEVER modify payment_status (stays approved if already paid!)
    let failedOrder = existingOrder;
    if (localOrderId) {
      const patched = await dbPatchOrder(
        localOrderId,
        {
          service_id: String(service),
          smm_status: 'failed',
          smm_error: dispatch.error || 'Erro retornado pela Up Mídias.',
          smm_response_log: dispatch.raw ? JSON.stringify(dispatch.raw) : undefined,
        },
        body.orderSnapshot
      );
      failedOrder = patched.order;
    }

    return sendJson(res, dispatch.httpStatus || 400, {
      success: false,
      smm_status: 'failed',
      smm_error: dispatch.error,
      error: dispatch.error || 'Erro ao registrar pedido na Up Mídias.',
      pedido: failedOrder,
      raw: dispatch.raw,
      storageDriver: getActiveStorageDriver(),
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno ao enviar ordem para Up Mídias: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
