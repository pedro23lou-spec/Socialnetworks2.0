import { formatError } from './formatError';

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  statusText: string;
  isJson: boolean;
  data: T | null;
  rawText: string;
  snippet: string;
  errorMessage: string;
}

/**
 * Strips script/style blocks and HTML tags, collapses whitespace, and limits length
 * so unexpected HTML/plain-text error pages (e.g. Vercel 404 or proxy HTML) render
 * cleanly in alerts/toasts without throwing JSON parse exceptions.
 */
export function sanitizeTextSnippet(raw: string, maxLen = 140): string {
  if (!raw) return '';
  const withoutBlocks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const stripped = withoutBlocks
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen).trim()}…`;
}

/**
 * Reads Response.text() first and attempts JSON.parse safely.
 * Never throws `SyntaxError: Unexpected token ... is not valid JSON`
 * and always produces a guaranteed string `errorMessage` (never an object `{ code, message }`).
 */
export async function safeParseJsonResponse<T = any>(
  res: Response
): Promise<SafeJsonResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err: unknown) {
    return {
      ok: false,
      status: res.status,
      statusText: res.statusText || '',
      isJson: false,
      data: null,
      rawText: '',
      snippet: '',
      errorMessage: `Falha ao ler resposta do servidor (HTTP ${res.status}): ${formatError(err, 'erro desconhecido')}`,
    };
  }

  const trimmed = rawText.trim();
  let data: T | null = null;
  let isJson = false;

  if (trimmed.length > 0) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') {
        data = parsed as T;
        isJson = true;
      }
    } catch {
      isJson = false;
    }
  }

  const snippet = sanitizeTextSnippet(trimmed, 140);

  let errorMessage = '';
  if (!isJson) {
    const detail = snippet || res.statusText || 'resposta vazia ou HTML';
    errorMessage =
      res.status === 404
        ? `Rota de API não encontrada (HTTP 404): "${detail}"`
        : `Resposta não-JSON do servidor (HTTP ${res.status}): "${detail}"`;
  } else {
    const record = data as Record<string, unknown>;
    const rawServerError =
      record?.error !== undefined && record?.error !== null
        ? record.error
        : record?.code !== undefined || record?.message !== undefined
        ? record
        : null;

    // Normalize non-string `data.error` (e.g. Vercel `{ error: { code, message } }`) in place
    if (record && record.error !== undefined && record.error !== null && typeof record.error !== 'string') {
      (record as Record<string, unknown>).error = formatError(
        record.error,
        `Erro do servidor (HTTP ${res.status})`
      );
    }

    if (!res.ok) {
      const serverMsg = rawServerError ? formatError(rawServerError, '') : '';
      errorMessage = serverMsg
        ? `${serverMsg} (HTTP ${res.status})`
        : `Erro do servidor (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}).`;
    }
  }

  return {
    ok: res.ok && isJson,
    status: res.status,
    statusText: res.statusText || '',
    isJson,
    data,
    rawText,
    snippet,
    errorMessage,
  };
}
