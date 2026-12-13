import {
  InfinitePayConfig,
  InstagramCheckConfig,
  PackageCategory,
  PackageItem,
  SmmConfig,
  SmmServiceIdType,
  WhatsAppConfig,
} from '../types';
import { formatError, safeDisplayText } from '../utils/formatError';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { getAdminAuthHeaders } from './adminTokenStore';

export const WHATSAPP_CONFIG_KEY = 'social_networks_whatsapp_config_v1';

export const DEFAULT_WHATSAPP_CONFIG: WhatsAppConfig = {
  number: '5541991945636',
  message: 'Olá! Vim pelo site Social Networks e preciso de suporte.',
};

export const DEFAULT_INSTAGRAM_CHECK_CONFIG: InstagramCheckConfig = {
  enabled: true,
  apiHost: 'instagram-scraper-api2.p.rapidapi.com',
  apiKey: '',
};

export type BackendStorageDriver = 'postgres' | 'supabase' | 'local' | 'ephemeral';

export interface FullServerSettings {
  smm: SmmConfig;
  infinitepay: InfinitePayConfig;
  whatsapp: WhatsAppConfig;
  instagramCheck: InstagramCheckConfig;
  packages?: PackageItem[];
  updatedAt?: string;
}

export function sanitizeServerPackageItems(raw: unknown): PackageItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: PackageItem[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = typeof (item as any).id === 'string' && (item as any).id.trim() ? (item as any).id.trim() : '';
    const name =
      typeof (item as any).name === 'string' && (item as any).name.trim() ? (item as any).name.trim() : '';
    const quantity = Math.round(Number((item as any).quantity));
    const price = Number((item as any).price);

    if (!id || seen.has(id) || !name) continue;
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    if (!Number.isFinite(price) || price <= 0) continue;

    seen.add(id);
    const category: PackageCategory =
      (item as any).category === 'curtidas' || (item as any).category === 'views'
        ? (item as any).category
        : 'seguidores';
    const origPrice = Number((item as any).originalPrice);
    const rawServiceId = (item as any).serviceId;
    const minPerPostRaw = Math.round(Number((item as any).minPerPost));
    const minPerPost =
      Number.isFinite(minPerPostRaw) && minPerPostRaw > 0
        ? minPerPostRaw
        : category === 'curtidas'
        ? 50
        : category === 'views'
        ? 100
        : undefined;

    const rawBump = (item as any).bump ?? (item as any).bump_config;
    let bump: PackageItem['bump'];
    if (rawBump && typeof rawBump === 'object' && !Array.isArray(rawBump)) {
      const bumpType = rawBump.type === 'views' ? 'views' : 'curtidas';
      const bumpQty = Math.round(Number(rawBump.quantity));
      const bumpPrice = Number(rawBump.price);
      const bumpServiceRaw = rawBump.serviceId ?? rawBump.service_id;
      const bumpServiceId =
        bumpServiceRaw !== undefined && bumpServiceRaw !== null && String(bumpServiceRaw).trim()
          ? String(bumpServiceRaw).trim().slice(0, 32)
          : undefined;
      const rawBumpIdType = String(rawBump.serviceIdType ?? rawBump.service_id_type ?? '')
        .trim()
        .toLowerCase();
      const bumpServiceIdType: SmmServiceIdType | undefined =
        rawBumpIdType === 'provider'
          ? 'provider'
          : rawBumpIdType === 'internal'
          ? 'internal'
          : undefined;
      if (
        Number.isFinite(bumpQty) &&
        bumpQty > 0 &&
        Number.isFinite(bumpPrice) &&
        bumpPrice >= 0
      ) {
        bump = {
          enabled: rawBump.enabled === true,
          type: bumpType,
          quantity: bumpQty,
          price: Number(bumpPrice.toFixed(2)),
          ...(bumpServiceId ? { serviceId: bumpServiceId } : {}),
          ...(bumpServiceIdType ? { serviceIdType: bumpServiceIdType } : {}),
        };
      }
    }

    const rawSortOrder = (item as any).sortOrder ?? (item as any).sort_order;
    const parsedSortOrder =
      rawSortOrder !== undefined && rawSortOrder !== null && String(rawSortOrder).trim() !== ''
        ? Math.round(Number(rawSortOrder))
        : NaN;
    const sortOrder =
      Number.isFinite(parsedSortOrder) && parsedSortOrder >= 0 && parsedSortOrder <= 999_999
        ? parsedSortOrder
        : 100;

    cleaned.push({
      id,
      category,
      name,
      quantity,
      price: Number(price.toFixed(2)),
      originalPrice:
        Number.isFinite(origPrice) && origPrice > 0 ? Number(origPrice.toFixed(2)) : undefined,
      highlightTag:
        typeof (item as any).highlightTag === 'string' && (item as any).highlightTag.trim()
          ? (item as any).highlightTag.trim()
          : undefined,
      deliveryTime:
        typeof (item as any).deliveryTime === 'string' && (item as any).deliveryTime.trim()
          ? (item as any).deliveryTime.trim()
          : '5 a 15 minutos',
      serviceId:
        rawServiceId !== undefined && rawServiceId !== null && String(rawServiceId).trim()
          ? String(rawServiceId).trim()
          : undefined,
      ...(String((item as any).serviceIdType ?? (item as any).service_id_type ?? '')
        .trim()
        .toLowerCase() === 'provider'
        ? { serviceIdType: 'provider' as SmmServiceIdType }
        : String((item as any).serviceIdType ?? (item as any).service_id_type ?? '')
            .trim()
            .toLowerCase() === 'internal'
        ? { serviceIdType: 'internal' as SmmServiceIdType }
        : {}),
      ...(minPerPost !== undefined ? { minPerPost } : {}),
      ...(bump ? { bump } : {}),
      sortOrder,
      features: Array.isArray((item as any).features)
        ? (item as any).features.filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0)
        : [],
      active: (item as any).active !== false,
      createdAt:
        typeof (item as any).createdAt === 'number' && Number.isFinite((item as any).createdAt)
          ? (item as any).createdAt
          : Date.now(),
    });
  }

  cleaned.sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeServerSettings(raw: any): FullServerSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const smmRaw = raw.smm && typeof raw.smm === 'object' ? raw.smm : {};
  const infRaw = raw.infinitepay && typeof raw.infinitepay === 'object' ? raw.infinitepay : {};
  const waRaw = raw.whatsapp && typeof raw.whatsapp === 'object' ? raw.whatsapp : {};
  const igRaw =
    raw.instagramCheck && typeof raw.instagramCheck === 'object' ? raw.instagramCheck : {};

  const balanceNum = Number.parseFloat(String(smmRaw.balance ?? '0'));
  return {
    smm: {
      apiUrl: safeDisplayText(smmRaw.apiUrl, 'https://upmidiass.net/api/v2') || 'https://upmidiass.net/api/v2',
      apiKey: safeDisplayText(smmRaw.apiKey, ''),
      serviceIdType:
        String(smmRaw.serviceIdType || '').trim().toLowerCase() === 'provider'
          ? 'provider'
          : 'internal',
      enabled: smmRaw.enabled !== false,
      balance: Number.isFinite(balanceNum) ? balanceNum.toFixed(2) : '0.00',
      currency: safeDisplayText(smmRaw.currency, 'BRL') || 'BRL',
      lastTestedAt:
        typeof smmRaw.lastTestedAt === 'number' && Number.isFinite(smmRaw.lastTestedAt)
          ? smmRaw.lastTestedAt
          : undefined,
    },
    infinitepay: {
      merchantName: safeDisplayText(infRaw.merchantName, 'Social Networks') || 'Social Networks',
      handle: safeDisplayText(infRaw.handle, 'socialnetworks') || 'socialnetworks',
      pixKey: safeDisplayText(infRaw.pixKey, '45.123.456/0001-90'),
      pixKeyType: ['cnpj', 'cpf', 'email', 'phone', 'random'].includes(infRaw.pixKeyType)
        ? infRaw.pixKeyType
        : 'cnpj',
      apiKey: safeDisplayText(infRaw.apiKey, ''),
      webhookSecret: safeDisplayText(infRaw.webhookSecret, ''),
      paymentLinkUrl: safeDisplayText(infRaw.paymentLinkUrl, ''),
      checkoutMode: infRaw.checkoutMode === 'modal_qr' ? 'modal_qr' : 'payment_link',
      autoVerifyEnabled: infRaw.autoVerifyEnabled !== false,
      autoVerifySeconds: Math.min(120, Math.max(3, Number(infRaw.autoVerifySeconds) || 12)),
      enabled: infRaw.enabled !== false,
    },
    whatsapp: {
      number:
        String(waRaw.number || '').replace(/\D/g, '') || DEFAULT_WHATSAPP_CONFIG.number,
      message:
        safeDisplayText(waRaw.message, DEFAULT_WHATSAPP_CONFIG.message).trim() ||
        DEFAULT_WHATSAPP_CONFIG.message,
    },
    instagramCheck: {
      enabled: igRaw.enabled !== false,
      apiHost:
        igRaw.apiHost === ''
          ? ''
          : safeDisplayText(igRaw.apiHost, DEFAULT_INSTAGRAM_CHECK_CONFIG.apiHost),
      apiKey: safeDisplayText(igRaw.apiKey, ''),
      lastTestedAt:
        typeof igRaw.lastTestedAt === 'number' && Number.isFinite(igRaw.lastTestedAt)
          ? igRaw.lastTestedAt
          : undefined,
    },
    packages: sanitizeServerPackageItems(raw.packages),
    updatedAt: raw.updatedAt ? safeDisplayText(raw.updatedAt, '') : undefined,
  };
}

export function getSavedWhatsAppConfig(): WhatsAppConfig {
  try {
    const raw = localStorage.getItem(WHATSAPP_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const digits = String(parsed.number || '').replace(/\D/g, '');
        return {
          number: digits.length >= 10 ? digits : DEFAULT_WHATSAPP_CONFIG.number,
          message:
            typeof parsed.message === 'string' && parsed.message.trim()
              ? parsed.message.trim()
              : DEFAULT_WHATSAPP_CONFIG.message,
        };
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_WHATSAPP_CONFIG;
}

export function saveWhatsAppConfigLocal(config: WhatsAppConfig): void {
  try {
    localStorage.setItem(WHATSAPP_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

/**
 * Fetches ONLY non-secret public storefront settings (WhatsApp number/message & InfinitePay handle).
 */
export async function fetchPublicStoreSettings(): Promise<{
  whatsapp: WhatsAppConfig;
  infinitepayHandle?: string;
  merchantName?: string;
  instagramCheckEnabled: boolean;
  instagramCheckConfigured: boolean;
  packages?: PackageItem[];
  storageDriver?: BackendStorageDriver;
  dbConnected?: boolean;
  dbWarning?: string;
} | null> {
  try {
    const res = await fetch('/api/settings?scope=public', {
      headers: { Accept: 'application/json' },
    });
    const parsed = await safeParseJsonResponse(res);
    if (!parsed.ok || !parsed.data?.success) return null;

    const wa: WhatsAppConfig = {
      number:
        String(parsed.data.whatsapp?.number || '').replace(/\D/g, '') ||
        DEFAULT_WHATSAPP_CONFIG.number,
      message:
        safeDisplayText(parsed.data.whatsapp?.message, '').trim() ||
        DEFAULT_WHATSAPP_CONFIG.message,
    };
    saveWhatsAppConfigLocal(wa);

    return {
      whatsapp: wa,
      infinitepayHandle: parsed.data.infinitepay?.handle
        ? safeDisplayText(parsed.data.infinitepay.handle, '') || undefined
        : undefined,
      merchantName: parsed.data.infinitepay?.merchantName
        ? safeDisplayText(parsed.data.infinitepay.merchantName, '') || undefined
        : undefined,
      instagramCheckEnabled: parsed.data.instagramCheck?.enabled === true,
      instagramCheckConfigured: parsed.data.instagramCheck?.configured === true,
      packages: sanitizeServerPackageItems(parsed.data.packages),
      storageDriver: parsed.data.storageDriver,
      dbConnected:
        typeof parsed.data.dbConnected === 'boolean' ? parsed.data.dbConnected : undefined,
      dbWarning: parsed.data.dbWarning ? formatError(parsed.data.dbWarning, '') : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Loads full Social ADM settings from the backend database (requires authenticated Bearer token).
 */
export async function fetchAdminSettingsFromServer(): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  settings?: FullServerSettings;
  storageDriver?: BackendStorageDriver;
  dbConnected?: boolean;
  dbWarning?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/settings', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
    });
    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente.'
        ),
      };
    }
    if (!parsed.ok || !parsed.data?.success || !parsed.data?.settings) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Falha ao carregar configurações.'
        ),
      };
    }

    const sanitized = sanitizeServerSettings(parsed.data.settings);
    if (sanitized?.whatsapp) {
      saveWhatsAppConfigLocal(sanitized.whatsapp);
    }

    return {
      success: true,
      settings: sanitized,
      storageDriver: parsed.data.storageDriver,
      dbConnected:
        typeof parsed.data.dbConnected === 'boolean' ? parsed.data.dbConnected : undefined,
      dbWarning: parsed.data.dbWarning ? formatError(parsed.data.dbWarning, '') : undefined,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro de conexão ao carregar configurações: ${formatError(err, 'falha de rede')}`,
    };
  }
}

/**
 * Persists partial or full Social ADM settings to the backend database.
 */
export async function saveAdminSettingsToServer(patch: {
  smm?: Partial<SmmConfig>;
  infinitepay?: Partial<InfinitePayConfig>;
  whatsapp?: Partial<WhatsAppConfig>;
  instagramCheck?: Partial<InstagramCheckConfig>;
  packages?: PackageItem[];
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  settings?: FullServerSettings;
  storageDriver?: BackendStorageDriver;
  dbConnected?: boolean;
  dbWarning?: string;
  error?: string;
}> {
  if (patch.whatsapp?.number && patch.whatsapp?.message !== undefined) {
    saveWhatsAppConfigLocal({
      number: patch.whatsapp.number,
      message: patch.whatsapp.message,
    });
  }

  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify(patch),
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
          'Não foi possível salvar as configurações no banco de dados.'
        ),
      };
    }

    const sanitized = sanitizeServerSettings(parsed.data.settings);
    if (sanitized?.whatsapp) {
      saveWhatsAppConfigLocal(sanitized.whatsapp);
    }

    return {
      success: true,
      settings: sanitized,
      storageDriver: parsed.data.storageDriver,
      dbConnected:
        typeof parsed.data.dbConnected === 'boolean' ? parsed.data.dbConnected : undefined,
      dbWarning: parsed.data.dbWarning ? formatError(parsed.data.dbWarning, '') : undefined,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro de conexão ao salvar configurações: ${formatError(err, 'falha de rede')}`,
    };
  }
}

/**
 * Persists the storefront package catalog to the backend PostgreSQL/Supabase database.
 */
export async function saveAdminPackagesToServer(packages: PackageItem[]) {
  return saveAdminSettingsToServer({ packages });
}

/**
 * Tests the RapidAPI Instagram profile lookup from the Admin panel before enabling on the store.
 */
export async function testInstagramCheckConnection(params: {
  username?: string;
  apiHost?: string;
  apiKey?: string;
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  username?: string;
  name?: string;
  is_private?: boolean;
  postsCount?: number;
  resolvedHost?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/settings?action=instagram-check', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        testMode: true,
        username: params.username?.trim() || 'instagram',
        apiHost: params.apiHost?.trim() || undefined,
        apiKey: params.apiKey?.trim() || undefined,
      }),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.status === 401) {
      return {
        success: false,
        requiresReauth: true,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Sessão expirada. Faça login novamente.'
        ),
      };
    }

    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        error: formatError(
          parsed.data?.error ?? parsed.errorMessage,
          'Falha ao consultar API de verificação do Instagram.'
        ),
      };
    }

    return {
      success: true,
      username: safeDisplayText(parsed.data.username, ''),
      name: safeDisplayText(parsed.data.name, ''),
      is_private: Boolean(parsed.data.is_private),
      postsCount:
        typeof parsed.data.postsCount === 'number'
          ? parsed.data.postsCount
          : Array.isArray(parsed.data.posts)
          ? parsed.data.posts.length
          : 0,
      resolvedHost: safeDisplayText(parsed.data.resolvedHost, ''),
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Erro de conexão ao testar verificação: ${formatError(err, 'falha de rede')}`,
    };
  }
}
