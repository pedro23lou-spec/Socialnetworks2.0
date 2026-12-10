import { isRequestAuthenticatedAdmin } from '../../server-lib/auth.js';
import { getActiveStorageDriver } from '../../server-lib/db.js';
import { formatServerError, parseBody, sendJson, ServerlessReq, ServerlessRes } from '../../server-lib/http.js';
import { fetchUpMidiasBalance } from '../../server-lib/smm.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, {
      success: false,
      error: 'Método não permitido. Use POST ou GET.',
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
    const body = req.method === 'POST' ? parseBody(req.body) : {};
    const result = await fetchUpMidiasBalance({
      apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
    });

    if (!result.success) {
      return sendJson(res, result.httpStatus || 400, {
        success: false,
        error: result.error || 'Não foi possível consultar o saldo na Up Mídias.',
        storageDriver: getActiveStorageDriver(),
      });
    }

    return sendJson(res, 200, {
      success: true,
      balance: result.balance,
      currency: result.currency || 'BRL',
      storageDriver: getActiveStorageDriver(),
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno ao consultar saldo Up Mídias: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
