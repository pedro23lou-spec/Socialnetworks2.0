import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import {
  dbGetOrderById,
  dbGetSettings,
  dbPatchOrder,
  getActiveStorageDriver,
  normalizeSmmServiceIdType,
  SmmServiceIdType,
} from '../../server-lib/db.js';
import { formatServerError, parseBody, sendJson, ServerlessReq, ServerlessRes } from '../../server-lib/http.js';
import { dispatchOrderWithBump } from '../../server-lib/smm.js';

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
    const forceResend = body.force === true || body.forceResend === true;

    let existingOrder = null;
    if (localOrderId) {
      const lookup = await dbGetOrderById(localOrderId);
      existingOrder = lookup.order;

      const hasMainOrder = Boolean(
        existingOrder?.smm_order_id && String(existingOrder.smm_order_id).trim().length > 0
      );
      const needsBumpRetry = Boolean(
        existingOrder?.bump_enabled &&
          !(existingOrder?.bump_smm_order_id && String(existingOrder.bump_smm_order_id).trim().length > 0)
      );

      // Prevent accidental duplicate SMM order if main (and bump, when enabled) already exist,
      // unless an authenticated admin explicitly confirms a forced resend.
      if (hasMainOrder && !needsBumpRetry && !forceResend) {
        return sendJson(res, 200, {
          success: true,
          duplicate_prevented: true,
          order: existingOrder!.smm_order_id,
          smm_order_id: existingOrder!.smm_order_id,
          bump_smm_order_id: existingOrder!.bump_smm_order_id,
          smm_status: existingOrder!.smm_status,
          payment_status: existingOrder!.payment_status,
          pedido: existingOrder,
          message: `Ordem #${existingOrder!.smm_order_id} já foi enviada anteriormente para a Up Mídias (duplicidade evitada).`,
          storageDriver: lookup.driver,
        });
      }
    }

    const snapshot = body.orderSnapshot && typeof body.orderSnapshot === 'object' ? body.orderSnapshot : {};
    const pkgId = String(existingOrder?.pacote_id ?? snapshot?.pacote_id ?? '').trim();
    let matchedPkg:
      | {
          serviceId?: string;
          serviceIdType?: SmmServiceIdType;
          bump?: { serviceId?: string; serviceIdType?: SmmServiceIdType };
        }
      | undefined;
    let globalServiceIdType: SmmServiceIdType | undefined;
    try {
      const { settings } = await dbGetSettings();
      globalServiceIdType = normalizeSmmServiceIdType(settings.smm?.serviceIdType);
      if (pkgId) {
        matchedPkg = settings.packages?.find((p) => p.id === pkgId);
      }
    } catch {
      // ignore settings lookup failure
    }

    const explicitService =
      body.service !== undefined && body.service !== null && String(body.service).trim() !== ''
        ? String(body.service).trim()
        : body.service_id !== undefined && body.service_id !== null && String(body.service_id).trim() !== ''
        ? String(body.service_id).trim()
        : '';

    const service =
      explicitService ||
      (forceResend && matchedPkg?.serviceId ? String(matchedPkg.serviceId).trim() : '') ||
      existingOrder?.service_id ||
      snapshot?.service_id ||
      matchedPkg?.serviceId ||
      (existingOrder?.pacote_categoria === 'seguidores' ? '101' : '102');

    const explicitServiceIdType = normalizeSmmServiceIdType(
      body.service_id_type ?? body.serviceIdType
    );
    const serviceIdType: SmmServiceIdType =
      explicitServiceIdType ||
      normalizeSmmServiceIdType(matchedPkg?.serviceIdType) ||
      (forceResend ? globalServiceIdType : normalizeSmmServiceIdType(existingOrder?.service_id_type)) ||
      globalServiceIdType ||
      normalizeSmmServiceIdType(existingOrder?.service_id_type) ||
      normalizeSmmServiceIdType(snapshot?.service_id_type) ||
      normalizeSmmServiceIdType(process.env.UPMIDIAS_SERVICE_ID_TYPE) ||
      'internal';

    const link = body.link ?? existingOrder?.cliente_instagram ?? snapshot?.cliente_instagram ?? '';
    const quantity = Number(body.quantity ?? existingOrder?.quantidade ?? snapshot?.quantidade ?? 0);
    const selectedPosts = Array.isArray(body.selected_posts)
      ? body.selected_posts
      : existingOrder?.selected_posts ?? snapshot?.selected_posts;

    const bumpEnabled = Boolean(
      body.bump_enabled ?? existingOrder?.bump_enabled ?? snapshot?.bump_enabled
    );
    const bumpType = (body.bump_type ?? existingOrder?.bump_type ?? snapshot?.bump_type) === 'views'
      ? 'views'
      : 'curtidas';
    const bumpQuantity = Number(
      body.bump_quantity ?? existingOrder?.bump_quantity ?? snapshot?.bump_quantity ?? 0
    );
    const bumpTargets = Array.isArray(body.bump_targets)
      ? body.bump_targets
      : existingOrder?.bump_targets ?? snapshot?.bump_targets;

    const explicitBumpService =
      body.bump_service_id !== undefined &&
      body.bump_service_id !== null &&
      String(body.bump_service_id).trim() !== ''
        ? String(body.bump_service_id).trim()
        : '';

    const bumpService =
      explicitBumpService ||
      (forceResend && matchedPkg?.bump?.serviceId ? String(matchedPkg.bump.serviceId).trim() : '') ||
      existingOrder?.bump_service_id ||
      snapshot?.bump_service_id ||
      matchedPkg?.bump?.serviceId;

    const bumpServiceIdType: SmmServiceIdType =
      normalizeSmmServiceIdType(body.bump_service_id_type ?? body.bumpServiceIdType) ||
      normalizeSmmServiceIdType(matchedPkg?.bump?.serviceIdType) ||
      serviceIdType;

    const dispatch = await dispatchOrderWithBump({
      mainService: service,
      mainServiceIdType: serviceIdType,
      targetLink: link,
      totalQuantity: quantity,
      selectedPosts,
      existingMainOrderId: existingOrder?.smm_order_id,
      bumpEnabled,
      bumpType,
      bumpService,
      bumpServiceIdType,
      bumpQuantity,
      bumpTargets,
      existingBumpOrderId: existingOrder?.bump_smm_order_id,
      forceResend,
      overrides: {
        apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        serviceIdType,
      },
    });

    if (dispatch.success && dispatch.smmOrderId) {
      let updatedOrder = existingOrder;
      if (localOrderId) {
        const patched = await dbPatchOrder(
          localOrderId,
          {
            service_id: String(service),
            service_id_type: serviceIdType,
            smm_status: dispatch.smmStatus,
            smm_order_id: dispatch.smmOrderId,
            order_id_fornecedor: dispatch.smmOrderId,
            ...(dispatch.bumpSmmOrderId
              ? { bump_smm_order_id: dispatch.bumpSmmOrderId }
              : forceResend
              ? { bump_smm_order_id: '' }
              : {}),
            ...(bumpService ? { bump_service_id: String(bumpService) } : {}),
            smm_order_status: dispatch.smmStatus === 'partial' ? 'Partial' : 'In progress',
            smm_error: dispatch.error || '',
            mensagem_erro: dispatch.error || '',
            ...(forceResend ? { smm_start_count: '', smm_remains: '' } : {}),
            smm_response_log: JSON.stringify(dispatch.raw),
          },
          body.orderSnapshot
        );
        updatedOrder = patched.order;
      }

      return sendJson(res, 200, {
        success: true,
        forced: forceResend,
        order: dispatch.smmOrderId,
        smm_order_id: dispatch.smmOrderId,
        bump_smm_order_id: dispatch.bumpSmmOrderId,
        service_id_type: serviceIdType,
        smm_status: dispatch.smmStatus,
        ...(dispatch.error ? { message: dispatch.error } : {}),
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
          service_id_type: serviceIdType,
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
      service_id_type: serviceIdType,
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
