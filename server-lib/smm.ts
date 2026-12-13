import {
  CanonicalSmmStatus,
  dbGetOrderById,
  dbGetSettings,
  dbPatchOrder,
  dbSaveSettings,
  dbUpsertOrder,
  normalizeSmmServiceIdType,
  OrderRecord,
  SmmServiceIdType,
  StorageDriver,
  toLegacySmmStatus,
} from './db.js';
import {
  DEFAULT_UPMIDIAS_API_URL,
  formatInstagramTargetLink,
  formatServerError,
  sanitizeSnippet,
  validatePublicHttpsUrl,
} from './http.js';

export interface SmmOverrides {
  apiUrl?: string;
  apiKey?: string;
  serviceIdType?: SmmServiceIdType;
  enabled?: boolean;
}

export function mapProviderStatusToCanonical(rawStatus?: string): CanonicalSmmStatus {
  if (!rawStatus) return 'pending';
  const s = rawStatus.trim().toLowerCase();
  if (
    s.includes('completed') ||
    s.includes('concluido') ||
    s.includes('concluído') ||
    s.includes('finished') ||
    s.includes('success')
  ) {
    return 'completed';
  }
  if (
    s.includes('progress') ||
    s.includes('processing') ||
    s.includes('active') ||
    s.includes('progresso')
  ) {
    return 'in_progress';
  }
  if (s.includes('cancel') || s.includes('refund') || s.includes('reembolsado')) {
    return 'canceled';
  }
  if (s.includes('partial') || s.includes('parcial')) {
    return 'partial';
  }
  if (s.includes('pending') || s.includes('pendente') || s.includes('queue') || s.includes('waiting')) {
    return 'pending';
  }
  if (s.includes('fail') || s.includes('error') || s.includes('erro')) {
    return 'failed';
  }
  return 'in_progress';
}

export async function resolveSmmCredentials(overrides?: SmmOverrides): Promise<{
  apiUrl: string | null;
  apiKey: string;
  serviceIdType: SmmServiceIdType;
  enabled: boolean;
}> {
  const { settings } = await dbGetSettings();
  const rawUrl =
    String(overrides?.apiUrl || '').trim() ||
    String(settings.smm.apiUrl || '').trim() ||
    String(process.env.UPMIDIAS_API_URL || '').trim() ||
    DEFAULT_UPMIDIAS_API_URL;

  const apiKey = (
    String(overrides?.apiKey || '').trim() ||
    String(settings.smm.apiKey || '').trim() ||
    String(process.env.UPMIDIAS_API_KEY || '').trim()
  ).slice(0, 256);

  const serviceIdType: SmmServiceIdType =
    normalizeSmmServiceIdType(overrides?.serviceIdType) ||
    normalizeSmmServiceIdType(settings.smm.serviceIdType) ||
    normalizeSmmServiceIdType(process.env.UPMIDIAS_SERVICE_ID_TYPE) ||
    'internal';

  const enabled =
    overrides?.enabled !== undefined ? Boolean(overrides.enabled) : settings.smm.enabled !== false;

  return {
    apiUrl: validatePublicHttpsUrl(rawUrl),
    apiKey,
    serviceIdType,
    enabled,
  };
}

async function postSmmForm(
  apiUrl: string,
  params: Record<string, string>,
  timeoutMs = 12_000
): Promise<{
  ok: boolean;
  httpStatus: number;
  data: any;
  rawSnippet: string;
  error?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const formData = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      formData.append(k, v);
    }

    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'SocialNetworksUpMidias/2.0',
        Accept: 'application/json, text/plain, */*',
      },
      body: formData.toString(),
      signal: controller.signal,
    });

    const rawText = await res.text();
    let data: any = null;
    try {
      data = rawText.trim() ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    const rawSnippet = sanitizeSnippet(rawText, 160) || res.statusText || 'resposta vazia';

    if (!data || typeof data !== 'object') {
      return {
        ok: false,
        httpStatus: res.status,
        data: null,
        rawSnippet,
        error: `Up Mídias retornou resposta não-JSON (HTTP ${res.status}): "${rawSnippet}"`,
      };
    }

    return {
      ok: res.ok,
      httpStatus: res.status,
      data,
      rawSnippet,
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 504,
      data: null,
      rawSnippet: '',
      error: isTimeout
        ? 'Tempo limite excedido ao comunicar com a Up Mídias (timeout 12s).'
        : `Falha de comunicação com a Up Mídias: ${String(err?.message || 'erro de rede').slice(0, 200)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchUpMidiasBalance(overrides?: SmmOverrides): Promise<{
  success: boolean;
  balance?: string;
  currency?: string;
  error?: string;
  httpStatus?: number;
}> {
  const creds = await resolveSmmCredentials(overrides);

  if (!creds.apiKey) {
    return {
      success: false,
      httpStatus: 400,
      error: 'Chave API da Up Mídias não configurada. Salve a chave em Configurações ou na variável UPMIDIAS_API_KEY.',
    };
  }

  if (!creds.apiUrl) {
    return {
      success: false,
      httpStatus: 400,
      error: 'URL da API Up Mídias inválida. Informe um endereço HTTPS público válido (ex: https://upmidiass.net/api/v2).',
    };
  }

  const upstream = await postSmmForm(creds.apiUrl, {
    key: creds.apiKey,
    action: 'balance',
  });

  if (upstream.error || !upstream.data) {
    return {
      success: false,
      httpStatus: 502,
      error: upstream.error || 'Falha ao ler saldo da Up Mídias.',
    };
  }

  if (upstream.data.error) {
    return {
      success: false,
      httpStatus: 400,
      error: formatServerError(upstream.data.error, 'Erro retornado pela Up Mídias.').slice(0, 300),
    };
  }

  if (upstream.data.balance === undefined || upstream.data.balance === null) {
    return {
      success: false,
      httpStatus: 502,
      error: 'Resposta inesperada da Up Mídias ao consultar saldo (campo balance ausente).',
    };
  }

  const balance = String(upstream.data.balance).trim();
  const currency = String(upstream.data.currency || 'BRL').trim().toUpperCase().slice(0, 12);

  // Persist refreshed balance snapshot in DB best-effort
  try {
    await dbSaveSettings({
      smm: { balance, currency, lastTestedAt: Date.now() },
    });
  } catch {
    // ignore non-fatal cache update error
  }

  return { success: true, balance, currency };
}

export async function sendSingleOrderToUpMidias(params: {
  service: string | number;
  serviceIdType?: SmmServiceIdType;
  link: string;
  quantity: number;
  overrides?: SmmOverrides;
}): Promise<{
  success: boolean;
  smmOrderId?: string;
  error?: string;
  raw?: any;
  httpStatus: number;
}> {
  const creds = await resolveSmmCredentials(params.overrides);

  if (!creds.apiKey) {
    return {
      success: false,
      httpStatus: 400,
      error:
        'Chave API da Up Mídias não configurada. Adicione a chave em Configurações e clique em Reenviar.',
      raw: { error: 'missing_api_key' },
    };
  }

  if (!creds.apiUrl) {
    return {
      success: false,
      httpStatus: 400,
      error: 'URL da API Up Mídias inválida. Informe um endereço HTTPS público válido.',
      raw: { error: 'invalid_api_url' },
    };
  }

  const service = String(params.service || '').trim().slice(0, 32);
  const serviceIdType: SmmServiceIdType =
    normalizeSmmServiceIdType(params.serviceIdType) || creds.serviceIdType || 'internal';
  const formatted = formatInstagramTargetLink(params.link);
  const targetLink = formatted.link;
  const quantity = Math.round(Number(params.quantity || 0));

  if (!service || !targetLink || !Number.isFinite(quantity) || quantity <= 0 || quantity > 10_000_000) {
    return {
      success: false,
      httpStatus: 400,
      error: 'Parâmetros inválidos para envio ao fornecedor (ID do serviço, @usuario/link e quantidade).',
      raw: { error: 'incomplete_order_payload', service, quantity },
    };
  }

  const upstream = await postSmmForm(creds.apiUrl, {
    key: creds.apiKey,
    action: 'add',
    service,
    service_id_type: serviceIdType,
    link: targetLink,
    quantity: String(quantity),
  });

  if (upstream.error || !upstream.data) {
    return {
      success: false,
      httpStatus: 502,
      error: upstream.error || 'Falha ao enviar ordem para a Up Mídias.',
      raw: { httpStatus: upstream.httpStatus, snippet: upstream.rawSnippet },
    };
  }

  if (!upstream.ok || upstream.data.error || !upstream.data.order) {
    return {
      success: false,
      httpStatus: 400,
      error: formatServerError(
        upstream.data.error || upstream.data.message,
        `Pedido recusado pela Up Mídias (HTTP ${upstream.httpStatus}).`
      ).slice(0, 400),
      raw: upstream.data,
    };
  }

  return {
    success: true,
    httpStatus: 200,
    smmOrderId: String(upstream.data.order).trim(),
    raw: upstream.data,
  };
}

export async function fetchUpMidiasOrderStatus(params: {
  smmOrderId: string | number;
  overrides?: SmmOverrides;
}): Promise<{
  success: boolean;
  smmStatus?: CanonicalSmmStatus;
  legacyStatus?: string;
  rawStatus?: string;
  startCount?: string | number;
  remains?: string | number;
  raw?: any;
  error?: string;
  httpStatus: number;
}> {
  const creds = await resolveSmmCredentials(params.overrides);
  if (!creds.apiKey) {
    return {
      success: false,
      httpStatus: 400,
      error: 'Chave API da Up Mídias não configurada.',
    };
  }
  if (!creds.apiUrl) {
    return {
      success: false,
      httpStatus: 400,
      error: 'URL da API Up Mídias inválida.',
    };
  }

  const rawIds = String(params.smmOrderId || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (rawIds.length === 0) {
    return {
      success: false,
      httpStatus: 400,
      error: 'ID da ordem SMM inválido.',
    };
  }

  if (rawIds.length === 1) {
    const upstream = await postSmmForm(creds.apiUrl, {
      key: creds.apiKey,
      action: 'status',
      order: rawIds[0],
    });

    if (upstream.error || !upstream.data) {
      return {
        success: false,
        httpStatus: 502,
        error: upstream.error || 'Falha ao consultar status na Up Mídias.',
      };
    }

    if (upstream.data.error) {
      return {
        success: false,
        httpStatus: 400,
        error: formatServerError(upstream.data.error, 'Erro retornado pela Up Mídias.').slice(0, 300),
      };
    }

    const rawStatus = String(upstream.data.status || '').trim();
    const canonical = mapProviderStatusToCanonical(rawStatus);
    return {
      success: true,
      httpStatus: 200,
      smmStatus: canonical,
      legacyStatus: toLegacySmmStatus(canonical),
      rawStatus,
      startCount: upstream.data.start_count,
      remains: upstream.data.remains,
      raw: upstream.data,
    };
  }

  // Multi-post order: check each sub-order ID and aggregate cleanly
  const statuses: CanonicalSmmStatus[] = [];
  const rawResults: any[] = [];
  let totalRemains = 0;

  for (const subId of rawIds) {
    const upstream = await postSmmForm(creds.apiUrl, {
      key: creds.apiKey,
      action: 'status',
      order: subId,
    });
    if (upstream.data && !upstream.data.error && upstream.data.status) {
      const mapped = mapProviderStatusToCanonical(String(upstream.data.status));
      statuses.push(mapped);
      totalRemains += Math.max(0, Number(upstream.data.remains) || 0);
      rawResults.push({ order: subId, ...upstream.data });
    } else {
      rawResults.push({ order: subId, error: upstream.error || upstream.data?.error || 'Falha' });
    }
  }

  if (statuses.length === 0) {
    return {
      success: false,
      httpStatus: 502,
      error: 'Não foi possível consultar o status das sub-ordens na API SMM.',
    };
  }

  let aggregated: CanonicalSmmStatus = 'in_progress';
  if (statuses.every((s) => s === 'completed')) aggregated = 'completed';
  else if (statuses.every((s) => s === 'canceled')) aggregated = 'canceled';
  else if (statuses.every((s) => s === 'failed')) aggregated = 'failed';
  else if (statuses.some((s) => s === 'partial')) aggregated = 'partial';
  else if (statuses.every((s) => s === 'pending')) aggregated = 'pending';

  return {
    success: true,
    httpStatus: 200,
    smmStatus: aggregated,
    legacyStatus: toLegacySmmStatus(aggregated),
    rawStatus: `${rawResults.length} sub-ordens (${aggregated})`,
    remains: totalRemains,
    raw: rawResults,
  };
}

export async function dispatchOrderToSmmProvider(params: {
  service: string | number;
  serviceIdType?: SmmServiceIdType;
  targetLink: string;
  totalQuantity: number;
  selectedPosts?: Array<{ url: string; quantity: number }>;
  overrides?: SmmOverrides;
}): Promise<{
  success: boolean;
  smmStatus: CanonicalSmmStatus;
  smmOrderId?: string;
  error?: string;
  raw?: any;
  httpStatus: number;
  dispatchedCount: number;
}> {
  const validPosts = Array.isArray(params.selectedPosts)
    ? params.selectedPosts.filter(
        (p) =>
          p &&
          typeof p.url === 'string' &&
          p.url.trim().length > 0 &&
          Number.isFinite(Number(p.quantity)) &&
          Number(p.quantity) > 0
      )
    : [];

  if (validPosts.length === 0) {
    const single = await sendSingleOrderToUpMidias({
      service: params.service,
      serviceIdType: params.serviceIdType,
      link: params.targetLink,
      quantity: params.totalQuantity,
      overrides: params.overrides,
    });
    return {
      success: single.success,
      smmStatus: single.success ? 'sent' : 'failed',
      smmOrderId: single.smmOrderId,
      error: single.error,
      raw: single.raw,
      httpStatus: single.httpStatus,
      dispatchedCount: single.success ? 1 : 0,
    };
  }

  const results: Array<{
    url: string;
    quantity: number;
    success: boolean;
    smmOrderId?: string;
    error?: string;
    raw?: any;
  }> = [];

  for (const post of validPosts) {
    const res = await sendSingleOrderToUpMidias({
      service: params.service,
      serviceIdType: params.serviceIdType,
      link: post.url,
      quantity: Math.round(Number(post.quantity)),
      overrides: params.overrides,
    });
    results.push({
      url: post.url,
      quantity: Math.round(Number(post.quantity)),
      success: res.success,
      smmOrderId: res.smmOrderId,
      error: res.error,
      raw: res.raw,
    });
  }

  const successful = results.filter((r) => r.success && r.smmOrderId);
  const failed = results.filter((r) => !r.success);
  const joinedIds = successful.map((r) => r.smmOrderId!).join(', ');

  if (successful.length === results.length) {
    return {
      success: true,
      smmStatus: 'sent',
      smmOrderId: joinedIds,
      raw: { multiPost: true, orders: results },
      httpStatus: 200,
      dispatchedCount: successful.length,
    };
  }

  if (successful.length > 0) {
    return {
      success: true,
      smmStatus: 'partial',
      smmOrderId: joinedIds,
      error: `${failed.length} de ${results.length} publicações falharam no envio: ${failed[0]?.error || 'erro parcial'}`,
      raw: { multiPost: true, orders: results },
      httpStatus: 207,
      dispatchedCount: successful.length,
    };
  }

  return {
    success: false,
    smmStatus: 'failed',
    error: failed[0]?.error || 'Erro ao enviar ordens para a API SMM.',
    raw: { multiPost: true, orders: results },
    httpStatus: 400,
    dispatchedCount: 0,
  };
}

function mergeSmmOrderIds(...parts: Array<string | undefined>): string | undefined {
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    for (const token of String(part).split(',')) {
      const cleaned = token.trim();
      if (cleaned) seen.add(cleaned);
    }
  }
  return seen.size > 0 ? Array.from(seen).join(', ') : undefined;
}

export async function dispatchOrderWithBump(params: {
  mainService: string | number;
  mainServiceIdType?: SmmServiceIdType;
  targetLink: string;
  totalQuantity: number;
  selectedPosts?: Array<{ url: string; quantity: number }>;
  existingMainOrderId?: string;
  bumpEnabled?: boolean;
  bumpType?: 'curtidas' | 'views';
  bumpService?: string | number;
  bumpServiceIdType?: SmmServiceIdType;
  bumpQuantity?: number;
  bumpTargets?: Array<{ url: string; quantity: number }>;
  existingBumpOrderId?: string;
  forceResend?: boolean;
  overrides?: SmmOverrides;
}): Promise<{
  success: boolean;
  smmStatus: CanonicalSmmStatus;
  smmOrderId?: string;
  mainSmmOrderId?: string;
  bumpSmmOrderId?: string;
  error?: string;
  raw?: any;
  httpStatus: number;
  dispatchedCount: number;
}> {
  const hasExistingMain = Boolean(
    params.existingMainOrderId && String(params.existingMainOrderId).trim().length > 0
  );
  const skipMain = hasExistingMain && !params.forceResend;

  const mainDispatch = skipMain
    ? {
        success: true,
        smmStatus: 'sent' as CanonicalSmmStatus,
        smmOrderId: String(params.existingMainOrderId).trim(),
        error: undefined,
        raw: { reusedExistingMain: true },
        httpStatus: 200,
        dispatchedCount: 0,
      }
    : await dispatchOrderToSmmProvider({
        service: params.mainService,
        serviceIdType: params.mainServiceIdType,
        targetLink: params.targetLink,
        totalQuantity: params.totalQuantity,
        selectedPosts: params.selectedPosts,
        overrides: params.overrides,
      });

  const shouldBump = Boolean(params.bumpEnabled && Number(params.bumpQuantity || 0) > 0);
  if (!shouldBump) {
    return {
      ...mainDispatch,
      mainSmmOrderId: mainDispatch.smmOrderId,
    };
  }

  const hasExistingBump = Boolean(
    params.existingBumpOrderId && String(params.existingBumpOrderId).trim().length > 0
  );
  const skipBump = hasExistingBump && !params.forceResend;
  const resolvedBumpService = String(params.bumpService || '').trim();

  const bumpDispatch = skipBump
    ? {
        success: true,
        smmStatus: 'sent' as CanonicalSmmStatus,
        smmOrderId: String(params.existingBumpOrderId).trim(),
        error: undefined,
        raw: { reusedExistingBump: true },
        httpStatus: 200,
        dispatchedCount: 0,
      }
    : !resolvedBumpService
    ? {
        success: false,
        smmStatus: 'failed' as CanonicalSmmStatus,
        smmOrderId: undefined,
        error: 'ID do serviço SMM do Extra (Order Bump) não configurado.',
        raw: { error: 'missing_bump_service_id' },
        httpStatus: 400,
        dispatchedCount: 0,
      }
    : await dispatchOrderToSmmProvider({
        service: resolvedBumpService,
        serviceIdType: params.bumpServiceIdType ?? params.mainServiceIdType,
        targetLink: params.targetLink,
        totalQuantity: Math.round(Number(params.bumpQuantity)),
        selectedPosts: params.bumpTargets,
        overrides: params.overrides,
      });

  const combinedOrderId = mergeSmmOrderIds(mainDispatch.smmOrderId, bumpDispatch.smmOrderId);
  const totalDispatched =
    (mainDispatch.dispatchedCount || 0) + (bumpDispatch.dispatchedCount || 0);
  const combinedRaw = {
    main: mainDispatch.raw,
    bump: bumpDispatch.raw,
  };

  if (mainDispatch.success && bumpDispatch.success && combinedOrderId) {
    const partialMsg = [mainDispatch.error, bumpDispatch.error].filter(Boolean).join(' | ');
    const status: CanonicalSmmStatus =
      mainDispatch.smmStatus === 'partial' || bumpDispatch.smmStatus === 'partial'
        ? 'partial'
        : 'sent';
    return {
      success: true,
      smmStatus: status,
      smmOrderId: combinedOrderId,
      mainSmmOrderId: mainDispatch.smmOrderId,
      bumpSmmOrderId: bumpDispatch.smmOrderId,
      ...(partialMsg ? { error: partialMsg } : {}),
      raw: combinedRaw,
      httpStatus: 200,
      dispatchedCount: totalDispatched,
    };
  }

  if (mainDispatch.success && mainDispatch.smmOrderId) {
    return {
      success: true,
      smmStatus: 'partial',
      smmOrderId: combinedOrderId,
      mainSmmOrderId: mainDispatch.smmOrderId,
      bumpSmmOrderId: bumpDispatch.smmOrderId,
      error: `Ordem principal enviada (#${mainDispatch.smmOrderId}), porém houve falha no envio do Extra: ${
        bumpDispatch.error || 'erro desconhecido'
      }`,
      raw: combinedRaw,
      httpStatus: 207,
      dispatchedCount: totalDispatched,
    };
  }

  if (bumpDispatch.success && bumpDispatch.smmOrderId) {
    return {
      success: true,
      smmStatus: 'partial',
      smmOrderId: combinedOrderId,
      mainSmmOrderId: mainDispatch.smmOrderId,
      bumpSmmOrderId: bumpDispatch.smmOrderId,
      error: `Extra enviado (#${bumpDispatch.smmOrderId}), porém houve falha na ordem principal: ${
        mainDispatch.error || 'erro desconhecido'
      }`,
      raw: combinedRaw,
      httpStatus: 207,
      dispatchedCount: totalDispatched,
    };
  }

  return {
    success: false,
    smmStatus: 'failed',
    smmOrderId: combinedOrderId,
    error: mainDispatch.error || bumpDispatch.error || 'Erro ao enviar ordens para a API SMM.',
    raw: combinedRaw,
    httpStatus: mainDispatch.httpStatus || bumpDispatch.httpStatus || 400,
    dispatchedCount: 0,
  };
}

/**
 * Canonical payment-approval + idempotent Up Mídias dispatch flow.
 * 1. Persists `payment_status = "approved"` FIRST (never reverted on SMM error).
 * 2. Prevents duplicate dispatch if main (and bump, when enabled) `smm_order_id` already exist.
 * 3. Sends main + optional bump orders to Up Mídias and persists `smm_status`, `smm_order_id`,
 *    and `bump_smm_order_id`.
 */
export async function approveOrderAndDispatch(params: {
  orderId: string;
  pixEndToEndId?: string;
  transactionId?: string;
  serviceId?: string | number;
  serviceIdType?: SmmServiceIdType;
  orderSnapshot?: Partial<OrderRecord>;
  dispatchSmm?: boolean;
  smmOverrides?: SmmOverrides;
}): Promise<{
  found: boolean;
  order: OrderRecord | null;
  driver: StorageDriver;
  duplicatePrevented: boolean;
  message: string;
}> {
  const cleanId = String(params.orderId || '').trim().slice(0, 80);
  const lookup = await dbGetOrderById(cleanId);

  let current = lookup.order;
  let driver = lookup.driver;

  if (!current && params.orderSnapshot && typeof params.orderSnapshot === 'object') {
    const created = await dbUpsertOrder({
      ...params.orderSnapshot,
      id: cleanId,
      payment_status: 'pending',
    });
    current = created.order;
    driver = created.driver;
  }

  if (!current) {
    return {
      found: false,
      order: null,
      driver,
      duplicatePrevented: false,
      message: `Pedido #${cleanId} não encontrado no banco de dados.`,
    };
  }

  const pixEndToEndId =
    String(params.pixEndToEndId || '').trim().slice(0, 128) ||
    current.pix_end_to_end_id ||
    `E32658120${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;

  const resolvedServiceId =
    String(params.serviceId || current.service_id || params.orderSnapshot?.service_id || '').trim() ||
    (current.pacote_categoria === 'seguidores' ? '101' : '102');

  // STEP 1: Persist payment_status = "approved" immediately (financial truth)
  const approvedSave = await dbPatchOrder(current.id, {
    payment_status: 'approved',
    status_pagamento: 'Aprovado',
    pix_end_to_end_id: pixEndToEndId,
    transaction_id: params.transactionId || current.transaction_id,
    service_id: resolvedServiceId,
  });
  current = approvedSave.order || current;
  driver = approvedSave.driver;

  const hasMainOrder = Boolean(current.smm_order_id && String(current.smm_order_id).trim().length > 0);
  const needsBumpDispatch = Boolean(
    current.bump_enabled && !(current.bump_smm_order_id && String(current.bump_smm_order_id).trim().length > 0)
  );

  // STEP 2: Strict duplicate prevention — if main (and bump when enabled) already exist, DO NOT re-send
  if (hasMainOrder && !needsBumpDispatch) {
    return {
      found: true,
      order: current,
      driver,
      duplicatePrevented: true,
      message: `Pix já aprovado e ordem #${current.smm_order_id} já enviada na Up Mídias (duplicidade evitada).`,
    };
  }

  const creds = await resolveSmmCredentials(params.smmOverrides);
  const shouldDispatch = params.dispatchSmm !== false && creds.enabled;

  if (!shouldDispatch) {
    return {
      found: true,
      order: current,
      driver,
      duplicatePrevented: false,
      message: 'Pix aprovado! Envio automático para Up Mídias está desativado (SMM Pendente).',
    };
  }

  // Lookup configured package for serviceIdType / bump_service_id fallback
  let matchedPkg:
    | { serviceIdType?: SmmServiceIdType; bump?: { serviceId?: string; serviceIdType?: SmmServiceIdType } }
    | undefined;
  if (current.pacote_id) {
    try {
      const { settings } = await dbGetSettings();
      matchedPkg = settings.packages?.find((p) => p.id === current!.pacote_id);
    } catch {
      // ignore fallback error
    }
  }

  const resolvedBumpServiceId =
    current.bump_service_id ||
    params.orderSnapshot?.bump_service_id ||
    matchedPkg?.bump?.serviceId;

  const resolvedMainServiceIdType: SmmServiceIdType =
    normalizeSmmServiceIdType(params.serviceIdType) ||
    normalizeSmmServiceIdType(current.service_id_type) ||
    normalizeSmmServiceIdType(params.orderSnapshot?.service_id_type) ||
    normalizeSmmServiceIdType(matchedPkg?.serviceIdType) ||
    creds.serviceIdType ||
    'internal';

  const resolvedBumpServiceIdType: SmmServiceIdType =
    normalizeSmmServiceIdType(matchedPkg?.bump?.serviceIdType) ||
    resolvedMainServiceIdType;

  // STEP 3: Dispatch main + optional Order Bump to SMM Provider
  // NEVER rollback payment_status on failure
  const dispatch = await dispatchOrderWithBump({
    mainService: resolvedServiceId,
    mainServiceIdType: resolvedMainServiceIdType,
    targetLink: current.cliente_instagram,
    totalQuantity: current.quantidade,
    selectedPosts: current.selected_posts,
    existingMainOrderId: current.smm_order_id,
    bumpEnabled: current.bump_enabled,
    bumpType: current.bump_type,
    bumpService: resolvedBumpServiceId,
    bumpServiceIdType: resolvedBumpServiceIdType,
    bumpQuantity: current.bump_quantity,
    bumpTargets: current.bump_targets,
    existingBumpOrderId: current.bump_smm_order_id,
    overrides: params.smmOverrides,
  });

  if (dispatch.success && dispatch.smmOrderId) {
    const sentSave = await dbPatchOrder(current.id, {
      payment_status: 'approved',
      service_id_type: resolvedMainServiceIdType,
      smm_status: dispatch.smmStatus,
      smm_order_id: dispatch.smmOrderId,
      order_id_fornecedor: dispatch.smmOrderId,
      ...(dispatch.bumpSmmOrderId ? { bump_smm_order_id: dispatch.bumpSmmOrderId } : {}),
      smm_order_status: dispatch.smmStatus === 'partial' ? 'Partial' : 'In progress',
      smm_error: dispatch.error || '',
      mensagem_erro: dispatch.error || '',
      smm_response_log: JSON.stringify(dispatch.raw),
    });
    current = sentSave.order || current;
    driver = sentSave.driver;
    const msg =
      dispatch.dispatchedCount > 1
        ? `Pix aprovado e ${dispatch.dispatchedCount} ordens (#${dispatch.smmOrderId}) enviadas para a API SMM!`
        : `Pix aprovado e ordem #${dispatch.smmOrderId} enviada para a Up Mídias!`;
    return {
      found: true,
      order: current,
      driver,
      duplicatePrevented: false,
      message: dispatch.error ? `${msg} (${dispatch.error})` : msg,
    };
  }

  const failSave = await dbPatchOrder(current.id, {
    payment_status: 'approved',
    smm_status: 'failed',
    smm_error: dispatch.error || 'Erro retornado pela Up Mídias.',
    smm_response_log: dispatch.raw ? JSON.stringify(dispatch.raw) : undefined,
  });
  current = failSave.order || current;
  driver = failSave.driver;

  return {
    found: true,
    order: current,
    driver,
    duplicatePrevented: false,
    message: `Pix aprovado! Porém houve falha no envio para a Up Mídias: ${current.smm_error}`,
  };
}
