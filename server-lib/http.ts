// Shared HTTP, validation, and sanitization utilities for Vercel Serverless Functions & Express

export interface ServerlessReq {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  params?: Record<string, string | undefined>;
  body?: any;
  ip?: string;
  socket?: { remoteAddress?: string };
}

export interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (payload: unknown) => any;
  setHeader: (name: string, value: string) => any;
  end?: (chunk?: any) => any;
}

export const DEFAULT_UPMIDIAS_API_URL = 'https://upmidiass.net/api/v2';
export const DEFAULT_INFINITEPAY_HANDLE = 'socialnetworks';
export const DEFAULT_WHATSAPP_NUMBER = '5541991945636';
export const DEFAULT_WHATSAPP_MESSAGE =
  'Olá! Vim pelo site Social Networks e preciso de suporte.';
export const DEFAULT_RAPIDAPI_HOST = 'instagram-scraper-api2.p.rapidapi.com';

const LEGACY_PLACEHOLDER_KEY_PREFIXES = ['inf_live_89a72b', 'whsec_98214fa'];

export function setJsonHeaders(res: ServerlessRes): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function sendJson(res: ServerlessRes, statusCode: number, payload: unknown): any {
  setJsonHeaders(res);
  return res.status(statusCode).json(payload);
}

export function headerValue(
  headers: ServerlessReq['headers'] | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const val = headers[name] ?? headers[target];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

export function getQueryParam(req: ServerlessReq, name: string): string {
  if (req?.query && req.query[name] !== undefined) {
    const val = req.query[name];
    return Array.isArray(val) ? String(val[0] || '').trim() : String(val || '').trim();
  }
  if (req?.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return (parsed.searchParams.get(name) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function parseBody(rawBody: any): Record<string, any> {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(rawBody)) {
    try {
      const parsed = JSON.parse(rawBody.toString('utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof rawBody === 'object' ? rawBody : {};
}

export function sanitizeSnippet(raw: string, maxLen = 160): string {
  const cleaned = String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, maxLen).trim()}…`;
}

export function formatServerError(
  err: unknown,
  fallback = 'Erro interno no servidor.',
  depth = 0
): string {
  if (depth > 4) return fallback;
  if (err === null || err === undefined) return fallback;
  if (typeof err === 'string') {
    const trimmed = err.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed.slice(0, 300) : fallback;
  }
  if (typeof err === 'number' || typeof err === 'boolean') {
    return String(err);
  }
  if (err instanceof Error) {
    const msg = typeof err.message === 'string' ? err.message.trim() : '';
    const code = (err as Error & { code?: unknown }).code;
    if (msg && code !== undefined && code !== null && String(code).trim()) {
      return `${msg} (${String(code).trim()})`.slice(0, 300);
    }
    if (msg) return msg.slice(0, 300);
  }
  if (Array.isArray(err)) {
    const joined = err
      .map((item) => formatServerError(item, '', depth + 1))
      .filter(Boolean)
      .join('; ');
    return joined ? joined.slice(0, 300) : fallback;
  }
  if (typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (rec.error !== undefined && rec.error !== err) {
      const nested = formatServerError(rec.error, '', depth + 1);
      if (nested) return nested;
    }
    const msgPart =
      typeof rec.message === 'string'
        ? rec.message.trim()
        : rec.message && typeof rec.message === 'object'
        ? formatServerError(rec.message, '', depth + 1)
        : '';
    const detailPart =
      typeof rec.detail === 'string'
        ? rec.detail.trim()
        : typeof rec.error_description === 'string'
        ? rec.error_description.trim()
        : typeof rec.hint === 'string'
        ? rec.hint.trim()
        : typeof rec.reason === 'string'
        ? rec.reason.trim()
        : '';
    const codePart =
      rec.code !== undefined && rec.code !== null && typeof rec.code !== 'object'
        ? String(rec.code).trim()
        : '';

    if (msgPart) {
      const withCode = codePart && !msgPart.includes(codePart) ? `${msgPart} (${codePart})` : msgPart;
      return withCode.slice(0, 300);
    }
    if (detailPart) {
      return (codePart ? `${detailPart} (${codePart})` : detailPart).slice(0, 300);
    }
    if (codePart) {
      return `Código ${codePart}`.slice(0, 300);
    }
    try {
      const json = JSON.stringify(rec);
      if (json && json !== '{}' && json !== '[]') return json.slice(0, 300);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function constantTimeEquals(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'ip6-localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.includes(':') ||
    host.startsWith('[')
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

export function validatePublicHttpsUrl(raw: unknown, fallback?: string): string | null {
  const candidate = String(raw || '').trim() || (fallback || '');
  if (!candidate || candidate.length > 300) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedPrivateHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeRedirectUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function sanitizeInfinitePayKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/^Bearer\s+/i, '').trim();
  if (!cleaned) return '';
  if (LEGACY_PLACEHOLDER_KEY_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return '';
  }
  return cleaned.slice(0, 256);
}

export function sanitizeInfinitePayHandle(
  raw: unknown,
  fallback = DEFAULT_INFINITEPAY_HANDLE
): string {
  const envFallback =
    String(process.env.INFINITEPAY_HANDLE || fallback)
      .replace(/[$@]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .trim() || DEFAULT_INFINITEPAY_HANDLE;
  const cleaned = String(raw ?? '')
    .replace(/[$@]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .trim()
    .slice(0, 50);
  return cleaned.length >= 2 ? cleaned : envFallback;
}

export function parseAmountInCents(body: any): { amountCents: number; amountReais: number } | null {
  if (body?.amount_cents !== undefined && body?.amount_cents !== null) {
    const centsNum = Number(body.amount_cents);
    if (Number.isInteger(centsNum) && centsNum >= 100 && centsNum <= 5_000_000) {
      return { amountCents: centsNum, amountReais: Number((centsNum / 100).toFixed(2)) };
    }
  }

  const candidate = body?.amount ?? body?.valor ?? body?.price;
  const raw =
    typeof candidate === 'string'
      ? Number(candidate.replace(',', '.').trim())
      : Number(candidate);

  if (!Number.isFinite(raw) || raw < 1 || raw > 50_000) {
    return null;
  }

  const cents = Math.round(raw * 100);
  if (!Number.isSafeInteger(cents) || cents < 100) return null;
  return { amountCents: cents, amountReais: Number((cents / 100).toFixed(2)) };
}

export function isValidInfinitePayCheckoutUrl(rawUrl: unknown, handle?: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const isAllowed =
      (host.endsWith('.infinitepay.io') && host.length > '.infinitepay.io'.length) ||
      (host.endsWith('.infinitepay.com.br') && host.length > '.infinitepay.com.br'.length);
    if (!isAllowed) return false;

    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return false;

    const lencToken = (parsed.searchParams.get('lenc') || '').trim();
    const hasSignedCheckoutToken = lencToken.length >= 10;

    if (host === 'link.infinitepay.io' && segments.length <= 1 && !hasSignedCheckoutToken) {
      return false;
    }

    if (
      (host === 'checkout.infinitepay.io' || host === 'checkout.infinitepay.com.br') &&
      segments.length === 1 &&
      !hasSignedCheckoutToken
    ) {
      const cleanHandle = handle ? sanitizeInfinitePayHandle(handle, '').toLowerCase() : '';
      if (!cleanHandle || segments[0].toLowerCase() === cleanHandle) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function formatInstagramTargetLink(raw: unknown): { display: string; link: string } {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { display: '', link: '' };

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return { display: trimmed, link: parsed.toString() };
      }
    } catch {
      // fall through
    }
  }

  const lower = trimmed.toLowerCase();
  if (lower.includes('instagram.com/') || lower.includes('instagr.am/')) {
    const withoutAt = trimmed.replace(/^@+/, '');
    return { display: withoutAt, link: `https://${withoutAt}` };
  }

  const username = trimmed.replace(/^@+/, '');
  if (!username) return { display: '', link: '' };
  return {
    display: `@${username}`,
    link: `https://instagram.com/${encodeURIComponent(username)}`,
  };
}

export function sanitizeWhatsappNumber(raw: unknown, fallback = DEFAULT_WHATSAPP_NUMBER): string {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 15);
  return digits.length >= 10 ? digits : fallback;
}

/**
 * Normalizes a RapidAPI base URL (https://...) or bare hostname into a clean public hostname,
 * returning null if the input uses an insecure scheme, credentials, or a private/loopback address.
 */
export function normalizeRapidApiHostInput(rawHost: unknown): string | null {
  const raw = String(rawHost ?? '').trim();
  if (!raw || raw.length > 300) return null;

  let hostCandidate = raw;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:') return null;
      if (parsed.username || parsed.password) return null;
      hostCandidate = parsed.hostname;
    } catch {
      return null;
    }
  } else {
    hostCandidate = raw.split(/[/?#]/)[0].trim();
  }

  const normalized = hostCandidate.toLowerCase();
  if (!normalized || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(normalized)) {
    return null;
  }
  if (isBlockedPrivateHost(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Generates a neutral numbered item description for payment gateway requests so
 * package/social-network keywords are never forwarded outside the store/admin DB.
 */
export function buildNeutralInfinitePayDescription(
  packageId: string,
  orderId: string,
  configuredPackages?: Array<{ id: string }>
): string {
  const cleanId = String(packageId || '').trim();
  const pkgIndex =
    cleanId && Array.isArray(configuredPackages)
      ? configuredPackages.findIndex((p) => p?.id === cleanId)
      : -1;
  if (pkgIndex >= 0) {
    return `Pacote ${pkgIndex + 1} - Serviço Digital`;
  }
  const safeOrderDigits = String(orderId || '')
    .replace(/[^0-9]/g, '')
    .slice(0, 12);
  return safeOrderDigits ? `Pacote Digital #${safeOrderDigits}` : 'Pacote Digital #01';
}

