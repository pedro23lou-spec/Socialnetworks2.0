import {
  checkLoginRateLimit,
  clearFailedLogins,
  extractBearerToken,
  getClientIp,
  getEnvAdminOverride,
  issueAdminToken,
  normalizeAdminUsername,
  recordFailedLogin,
  revokeAdminToken,
  safeUtf8Equal,
  verifyInitialFallbackCredentials,
  verifyStoredPassword,
} from '../_lib/auth.js';
import { dbGetAdminCredentials, getActiveStorageDriver, StorageDriver, StoredAdminCredRow } from '../_lib/db.js';
import {
  formatServerError,
  getQueryParam,
  parseBody,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from '../_lib/http.js';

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

  const action = getQueryParam(req, 'action').toLowerCase();
  if (action === 'logout') {
    const token = extractBearerToken(req);
    if (token) revokeAdminToken(token);
    return sendJson(res, 200, { success: true, message: 'Sessão encerrada.' });
  }

  const clientIp = getClientIp(req);
  const limit = checkLoginRateLimit(clientIp);
  if (!limit.allowed) {
    return sendJson(res, 429, {
      success: false,
      error: `Muitas tentativas de login. Aguarde ${Math.ceil((limit.retryAfterSec || 60) / 60)} min e tente novamente.`,
    });
  }

  try {
    const body = parseBody(req.body);
    const username = normalizeAdminUsername(body.username);
    const password = String(body.password || '').trim();

    if (!username || !password) {
      return sendJson(res, 400, {
        success: false,
        error: 'Informe o usuário e a senha para entrar.',
      });
    }

    // 1. Server environment override (if ADMIN_PASSWORD is configured)
    const envOverride = getEnvAdminOverride();
    if (envOverride) {
      const okUser = safeUtf8Equal(username, envOverride.username);
      const okPass = safeUtf8Equal(password, envOverride.password);
      if (okUser && okPass) {
        clearFailedLogins(clientIp);
        return sendJson(res, 200, {
          success: true,
          username: envOverride.username,
          token: issueAdminToken(envOverride.username),
          envManaged: true,
          dbConnected: true,
        });
      }
      recordFailedLogin(clientIp);
      return sendJson(res, 401, {
        success: false,
        error: 'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.',
      });
    }

    // 2. Persisted DB credentials (never crashes if DB is still initializing)
    let credential: StoredAdminCredRow | null = null;
    let driver: StorageDriver = getActiveStorageDriver();
    let dbConnected = false;
    let dbWarning: string | undefined;

    try {
      const dbResult = await dbGetAdminCredentials();
      credential = dbResult.credential;
      driver = dbResult.driver;
      dbConnected = dbResult.dbConnected;
      dbWarning = dbResult.dbWarning;
    } catch (dbErr: unknown) {
      dbConnected = false;
      dbWarning = `Banco de dados ainda inicializando: ${formatServerError(dbErr, 'operando com fallback inicial')}`;
    }

    if (credential) {
      const storedUsername = normalizeAdminUsername(credential.username);
      const okUser = safeUtf8Equal(username, storedUsername);
      const okPass = verifyStoredPassword(password, credential);
      if (okUser && okPass) {
        clearFailedLogins(clientIp);
        return sendJson(res, 200, {
          success: true,
          username: storedUsername,
          token: issueAdminToken(storedUsername),
          storageDriver: driver,
          dbConnected,
          ...(dbWarning ? { dbWarning } : {}),
        });
      }
      recordFailedLogin(clientIp);
      return sendJson(res, 401, {
        success: false,
        error: 'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.',
      });
    }

    // 3. Initial fallback (only when NO record is saved in DB yet)
    if (verifyInitialFallbackCredentials(username, password)) {
      clearFailedLogins(clientIp);
      return sendJson(res, 200, {
        success: true,
        username: 'admin',
        token: issueAdminToken('admin'),
        isDefaultFallback: true,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
      });
    }

    recordFailedLogin(clientIp);
    return sendJson(res, 401, {
      success: false,
      error: 'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.',
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro interno na autenticação: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
