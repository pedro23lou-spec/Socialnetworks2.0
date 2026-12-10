const LEGACY_PLACEHOLDER_KEY_PREFIXES = [
  'inf_live_89a72b',
  'whsec_98214fa',
];

const ALLOWED_INFINITEPAY_HOST_SUFFIXES = [
  '.infinitepay.io',
  '.infinitepay.com.br',
];

/**
 * Strips known legacy demo placeholder strings so invalid keys are never sent
 * to InfinitePay's API.
 */
export function sanitizeInfinitePayKey(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/^Bearer\s+/i, '').trim();
  if (!cleaned) return '';
  if (LEGACY_PLACEHOLDER_KEY_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return '';
  }
  return cleaned;
}

/**
 * Normalizes an InfinitePay handle (InfiniteTag) without leading $ or @.
 */
export function sanitizeInfinitePayHandle(raw?: unknown, fallback = 'socialnetworks'): string {
  const cleaned = String(raw ?? '')
    .replace(/[$@]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .trim()
    .slice(0, 50);
  return cleaned.length >= 2 ? cleaned : fallback;
}

/**
 * Converts a BRL price (e.g. 19.90 or "19,90") to an exact integer in centavos (1990).
 * Returns null if the value is invalid, non-finite, below R$ 1,00, or above R$ 50.000,00.
 */
export function toAmountInCents(amountReais: unknown): number | null {
  const parsed =
    typeof amountReais === 'string'
      ? Number(amountReais.replace(',', '.').trim())
      : Number(amountReais);

  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 50000) {
    return null;
  }

  const cents = Math.round(parsed * 100);
  return Number.isSafeInteger(cents) && cents >= 100 ? cents : null;
}

/**
 * Verifies that a checkout URL is an HTTPS InfinitePay hosted checkout link
 * WITH a generated dynamic invoice/link path or signed `lenc` token — explicitly
 * rejecting the static free-amount base link (https://link.infinitepay.io/<handle>).
 */
export function isValidInfinitePayCheckoutUrl(rawUrl: unknown, handle?: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  const isAllowedHost = ALLOWED_INFINITEPAY_HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );
  if (!isAllowedHost) return false;

  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // Reject bare domain with no checkout/invoice identifier
  if (segments.length === 0) return false;

  const lencToken = (parsed.searchParams.get('lenc') || '').trim();
  const hasSignedCheckoutToken = lencToken.length >= 10;

  // Reject static free-amount InfiniteTag links:
  // https://link.infinitepay.io/socialnetworks (even with ?amount=... which InfinitePay ignores)
  if (host === 'link.infinitepay.io') {
    if (segments.length <= 1 && !hasSignedCheckoutToken) return false;
  }

  // On checkout.infinitepay.io / checkout.infinitepay.com.br, require either a slug path segment
  // (e.g. /invoices/abc, /link/abc) OR the official encrypted ?lenc=... query token returned by /links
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
}

/**
 * Formats an Instagram username or full publication URL cleanly without breaking links.
 */
export function formatInstagramTarget(raw: unknown): {
  display: string;
  link: string;
} {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { display: '', link: '' };
  }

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
  return {
    display: `@${username}`,
    link: `https://instagram.com/${encodeURIComponent(username)}`,
  };
}
