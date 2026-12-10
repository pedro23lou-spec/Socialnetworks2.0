/**
 * Global defensive error & value formatting helpers to guarantee
 * NO raw error object (such as Vercel/Postgres/Supabase `{ code, message }`)
 * is ever rendered directly into React JSX (preventing Minified React error #31).
 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function extractMessageFromObject(obj: Record<string, unknown>, depth = 0): string {
  if (depth > 4) return '';

  const rawCode =
    typeof obj.code === 'string' || typeof obj.code === 'number'
      ? String(obj.code).trim()
      : typeof obj.statusCode === 'number'
      ? String(obj.statusCode)
      : '';

  // Check nested `error` property first (e.g. Vercel `{ error: { code, message } }`)
  if (obj.error !== undefined && obj.error !== null) {
    const nested = formatErrorInternal(obj.error, '', depth + 1);
    if (nested) {
      return rawCode && !nested.includes(rawCode) ? `${nested} (Código: ${rawCode})` : nested;
    }
  }

  const candidateFields = [
    obj.message,
    obj.error_description,
    obj.detail,
    obj.details,
    obj.hint,
    obj.reason,
    obj.msg,
    obj.statusText,
  ];

  for (const field of candidateFields) {
    if (field !== undefined && field !== null) {
      const extracted = formatErrorInternal(field, '', depth + 1);
      if (extracted) {
        return rawCode && !extracted.includes(rawCode)
          ? `${extracted} (Código: ${rawCode})`
          : extracted;
      }
    }
  }

  if (rawCode) {
    return `Erro código ${rawCode}`;
  }

  return '';
}

function formatErrorInternal(err: unknown, fallback: string, depth: number): string {
  if (err === null || err === undefined) return fallback;

  if (typeof err === 'string') {
    const trimmed = err.trim();
    if (!trimmed || trimmed === '[object Object]') return fallback;
    return trimmed;
  }

  if (typeof err === 'number' || typeof err === 'boolean' || typeof err === 'bigint') {
    return String(err);
  }

  if (err instanceof Error) {
    const anyErr = err as Error & { code?: unknown; detail?: unknown };
    const baseMsg = typeof err.message === 'string' ? err.message.trim() : '';
    const detailMsg =
      typeof anyErr.detail === 'string' ? anyErr.detail.trim() : '';
    const code =
      typeof anyErr.code === 'string' || typeof anyErr.code === 'number'
        ? String(anyErr.code).trim()
        : '';

    const combined = [baseMsg, detailMsg].filter(Boolean).join(' — ');
    if (combined && combined !== '[object Object]') {
      return code && !combined.includes(code)
        ? `${combined} (Código: ${code})`
        : combined;
    }
    if (code) return `Erro ${code}`;
    return fallback;
  }

  if (Array.isArray(err)) {
    const parts = err
      .map((item) => formatErrorInternal(item, '', depth + 1))
      .filter(Boolean);
    return parts.length > 0 ? parts.join('; ') : fallback;
  }

  if (isPlainRecord(err)) {
    const extracted = extractMessageFromObject(err, depth);
    if (extracted) return extracted;

    try {
      const serialized = JSON.stringify(err);
      if (serialized && serialized !== '{}' && serialized !== '[]') {
        return serialized.length > 260 ? `${serialized.slice(0, 260)}…` : serialized;
      }
    } catch {
      // ignore circular JSON errors
    }
  }

  return fallback;
}

/**
 * Converts any thrown value, API error payload (`{ code, message }`, `{ error: { code, message } }`),
 * Error instance, or primitive into a guaranteed clean string safe to render in React JSX.
 */
export function formatError(
  err: unknown,
  fallback = 'Ocorreu um erro inesperado.'
): string {
  const result = formatErrorInternal(err, fallback, 0);
  const cleaned = typeof result === 'string' ? result.trim() : '';
  if (!cleaned || cleaned === '[object Object]') {
    return fallback;
  }
  return cleaned.length > 500 ? `${cleaned.slice(0, 500)}…` : cleaned;
}

/**
 * Coerces any dynamic value (from DB/API/cache) into a safe primitive string for JSX text rendering.
 * Prevents React Error #31 if an API field unexpectedly returns an object instead of a string.
 */
export function safeDisplayText(val: unknown, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    return val === '[object Object]' ? fallback : val;
  }
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return String(val);
  }
  if (typeof val === 'object') {
    const formatted = formatErrorInternal(val, '', 0);
    if (formatted) return formatted;
    try {
      const json = JSON.stringify(val);
      return json && json !== '{}' ? json : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}
