import {
  getEnvAdminOverride,
  hashPasswordScrypt,
  INITIAL_FALLBACK_USERNAME,
  isRequestAuthenticatedAdmin,
  issueAdminToken,
  normalizeAdminUsername,
  validateNewAdminCredentials,
} from '../../server-lib/auth.js';
import {
  dbGetAdminCredentials,
  dbSaveAdminCredentials,
  getActiveStorageDriver,
} from '../../server-lib/db.js';
import { formatServerError, parseBody, sendJson, ServerlessReq, ServerlessRes } from '../../server-lib/http.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  const auth = isRequestAuthenticatedAdmin(req);
  if (!auth.authenticated) {
    return sendJson(res, 401, {
      success: false,
      requiresReauth: true,
      error: 'Sua sessão expirou. Faça login novamente em /adm para gerenciar as credenciais.',
    });
  }

  if (req.method === 'GET') {
    try {
      const envOverride = getEnvAdminOverride();
      if (envOverride) {
        return sendJson(res, 200, {
          success: true,
          username: envOverride.username,
          isCustom: true,
          envManaged: true,
          updatedAt: null,
        });
      }

      const { credential, driver, dbConnected, dbWarning } = await dbGetAdminCredentials();
      if (credential) {
        return sendJson(res, 200, {
          success: true,
          username: credential.username,
          isCustom: true,
          envManaged: false,
          updatedAt: credential.updatedAt,
          storageDriver: driver,
          dbConnected,
          ...(dbWarning ? { dbWarning } : {}),
        });
      }

      return sendJson(res, 200, {
        success: true,
        username: INITIAL_FALLBACK_USERNAME,
        isCustom: false,
        envManaged: false,
        updatedAt: null,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao ler credenciais no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      const envOverride = getEnvAdminOverride();
      if (envOverride) {
        return sendJson(res, 400, {
          success: false,
          error:
            'As credenciais estão gerenciadas pela variável de ambiente ADMIN_PASSWORD no servidor. Remova ou atualize a variável na Vercel para alterar.',
        });
      }

      const body = parseBody(req.body);
      const newUsername = normalizeAdminUsername(body.newUsername ?? body.username);
      const newPassword = String(body.newPassword ?? body.password ?? '').trim();
      const confirmPassword =
        body.confirmPassword !== undefined ? String(body.confirmPassword).trim() : undefined;

      const validationErr = validateNewAdminCredentials(newUsername, newPassword, confirmPassword);
      if (validationErr) {
        return sendJson(res, 400, { success: false, error: validationErr });
      }

      const { salt, hash } = hashPasswordScrypt(newPassword);
      const updatedAt = new Date().toISOString();
      const expectedDriver = getActiveStorageDriver();

      const { driver, dbConnected, dbWarning } = await dbSaveAdminCredentials({
        username: newUsername,
        salt,
        hash,
        algorithm: 'scrypt',
        updatedAt,
      });

      if ((expectedDriver === 'postgres' || expectedDriver === 'supabase') && !dbConnected) {
        return sendJson(res, 500, {
          success: false,
          error:
            dbWarning ||
            'Não foi possível gravar a nova senha no banco de dados PostgreSQL/Supabase.',
        });
      }

      return sendJson(res, 200, {
        success: true,
        username: newUsername,
        isCustom: true,
        updatedAt,
        token: issueAdminToken(newUsername),
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
        message: 'Novas credenciais de administrador salvas no banco de dados!',
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao salvar credenciais no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  return sendJson(res, 405, {
    success: false,
    error: 'Método não permitido. Use GET ou POST.',
  });
}
