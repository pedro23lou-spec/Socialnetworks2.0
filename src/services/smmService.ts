import { Pedido, SmmConfig, SmmServiceIdType } from '../types';
import { formatError, safeDisplayText } from '../utils/formatError';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { getAdminAuthHeaders } from './adminTokenStore';

export const SMM_CONFIG_KEY = 'social_networks_smm_config_v1';

export const DEFAULT_SMM_CONFIG: SmmConfig = {
  apiUrl: 'https://upmidiass.net/api/v2',
  apiKey: '',
  serviceIdType: 'internal',
  enabled: true,
  balance: '0.00',
  currency: 'BRL',
};

// Load SMM config from local storage cache (defensive against null/corrupted values)
export function getSavedSmmConfig(): SmmConfig {
  try {
    const raw = localStorage.getItem(SMM_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const balanceNum = Number.parseFloat(String(parsed.balance ?? '0'));
        return {
          ...DEFAULT_SMM_CONFIG,
          apiUrl:
            typeof parsed.apiUrl === 'string' && parsed.apiUrl.trim()
              ? parsed.apiUrl.trim()
              : DEFAULT_SMM_CONFIG.apiUrl,
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
          serviceIdType: parsed.serviceIdType === 'provider' ? 'provider' : 'internal',
          enabled: parsed.enabled !== false,
          balance: Number.isFinite(balanceNum) ? balanceNum.toFixed(2) : '0.00',
          currency:
            typeof parsed.currency === 'string' && parsed.currency.trim()
              ? parsed.currency.trim()
              : 'BRL',
          lastTestedAt:
            typeof parsed.lastTestedAt === 'number' && Number.isFinite(parsed.lastTestedAt)
              ? parsed.lastTestedAt
              : undefined,
        };
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_SMM_CONFIG;
}

// Save SMM config to local storage cache
export function saveSmmConfig(config: SmmConfig): void {
  try {
    localStorage.setItem(SMM_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

// Test SMM connection & fetch real balance via /api/smm/balance
export async function testSmmConnection(
  apiUrl?: string,
  apiKey?: string
): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  balance?: string;
  currency?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/smm/balance', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        ...(apiUrl ? { apiUrl } : {}),
        ...(apiKey ? { apiKey } : {}),
      }),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente em /adm.'
        ),
      };
    }

    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Não foi possível autenticar com a Up Mídias.'
        ),
      };
    }

    return {
      success: true,
      balance: safeDisplayText(parsed.data.balance, '0.00'),
      currency: safeDisplayText(parsed.data.currency, 'BRL') || 'BRL',
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro de conexão: ${formatError(err, 'Falha de rede')}`,
    };
  }
}

// Send / resend order to Up Mídias via /api/smm/order (updates DB & prevents duplicate order IDs)
export async function sendOrderToSmm(params: {
  apiUrl?: string;
  apiKey?: string;
  service: string | number;
  service_id_type?: SmmServiceIdType;
  bump_service_id_type?: SmmServiceIdType;
  link: string;
  quantity: number;
  localOrderId?: string;
  orderSnapshot?: Pedido;
  force?: boolean;
  forceResend?: boolean;
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  duplicatePrevented?: boolean;
  orderId?: string | number;
  pedido?: Pedido;
  message?: string;
  error?: string;
  raw?: any;
}> {
  try {
    const res = await fetch('/api/smm/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify(params),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente em /adm.'
        ),
      };
    }

    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Erro ao registrar pedido na Up Mídias.'
        ),
        pedido: parsed.data?.pedido,
        raw: parsed.isJson
          ? parsed.data
          : { httpStatus: parsed.status, snippet: parsed.snippet },
      };
    }

    const rawOrderId = parsed.data.smm_order_id ?? parsed.data.order;
    return {
      success: true,
      duplicatePrevented: Boolean(parsed.data.duplicate_prevented),
      orderId: rawOrderId !== undefined && rawOrderId !== null ? safeDisplayText(rawOrderId, '') : undefined,
      pedido: parsed.data.pedido,
      message: parsed.data.message ? safeDisplayText(parsed.data.message, '') : undefined,
      raw: parsed.data,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Falha na requisição SMM: ${formatError(err, 'erro de rede')}`,
    };
  }
}

// Check status of a single order in Up Mídias
export async function checkSmmOrderStatus(params: {
  apiUrl?: string;
  apiKey?: string;
  orderId?: string | number;
  localOrderId?: string;
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  status_smm?: string;
  raw_status?: string;
  start_count?: number | string;
  remains?: number | string;
  order?: any;
  error?: string;
}> {
  try {
    const res = await fetch('/api/smm/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify(params),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente em /adm.'
        ),
      };
    }

    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Não foi possível consultar o status da ordem na Up Mídias.'
        ),
      };
    }

    return {
      success: true,
      status_smm: safeDisplayText(parsed.data.status_smm, ''),
      raw_status: safeDisplayText(parsed.data.raw_status, ''),
      start_count: parsed.data.start_count,
      remains: parsed.data.remains,
      order: parsed.data.order,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro ao consultar status no fornecedor: ${formatError(err, 'erro de rede')}`,
    };
  }
}

// Sync all pending/active SMM orders with Up Mídias
export async function syncAllSmmOrders(params: {
  apiUrl?: string;
  apiKey?: string;
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  totalUpdated?: number;
  pedidos?: any[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/smm/status?mode=sync-all', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({ ...params, mode: 'sync-all' }),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente em /adm.'
        ),
      };
    }

    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Erro ao sincronizar ordens com a Up Mídias.'
        ),
      };
    }

    return {
      success: true,
      totalUpdated: Number(parsed.data.totalUpdated) || 0,
      pedidos: Array.isArray(parsed.data.pedidos) ? parsed.data.pedidos : [],
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro de sincronização SMM: ${formatError(err, 'erro de rede')}`,
    };
  }
}
