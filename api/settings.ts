import { isRequestAuthenticatedAdmin } from '../server-lib/auth.js';
import { dbGetSettings, dbSaveSettings, sanitizePackagesList } from '../server-lib/db.js';
import { handleInstagramCheck } from '../server-lib/instagramCheck.js';
import {
  formatServerError,
  getQueryParam,
  normalizeRapidApiHostInput,
  parseBody,
  sanitizeInfinitePayHandle,
  sanitizeInfinitePayKey,
  sanitizeWhatsappNumber,
  sendJson,
  ServerlessReq,
  ServerlessRes,
  validatePublicHttpsUrl,
} from '../server-lib/http.js';

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  const action = getQueryParam(req, 'action').toLowerCase();
  if (action === 'instagram-check') {
    return handleInstagramCheck(req, res);
  }

  // GET /api/settings?scope=public returns ONLY non-secret storefront config (WhatsApp + InfinitePay handle)
  if (req.method === 'GET') {
    const scope = getQueryParam(req, 'scope').toLowerCase();

    try {
      const { settings, driver, dbConnected, dbWarning } = await dbGetSettings();

      if (scope === 'public') {
        const effectiveIgKey = String(
          settings.instagramCheck?.apiKey || process.env.RAPIDAPI_KEY || ''
        ).trim();
        const isIgVerificationActive =
          settings.instagramCheck?.enabled !== false && Boolean(effectiveIgKey);

        return sendJson(res, 200, {
          success: true,
          whatsapp: {
            number: settings.whatsapp.number,
            message: settings.whatsapp.message,
          },
          infinitepay: {
            handle: settings.infinitepay.handle,
            merchantName: settings.infinitepay.merchantName,
            enabled: settings.infinitepay.enabled,
          },
          instagramCheck: {
            enabled: isIgVerificationActive,
            configured: Boolean(effectiveIgKey),
          },
          ...(Array.isArray(settings.packages) && settings.packages.length > 0
            ? { packages: settings.packages }
            : {}),
          storageDriver: driver,
          dbConnected,
          ...(dbWarning ? { dbWarning } : {}),
        });
      }

      const auth = isRequestAuthenticatedAdmin(req);
      if (!auth.authenticated) {
        return sendJson(res, 401, {
          success: false,
          requiresReauth: true,
          error: 'Autenticação de administrador necessária para ler configurações privadas.',
        });
      }

      return sendJson(res, 200, {
        success: true,
        settings,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao carregar configurações no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    const auth = isRequestAuthenticatedAdmin(req);
    if (!auth.authenticated) {
      return sendJson(res, 401, {
        success: false,
        requiresReauth: true,
        error: 'Sessão de administrador expirada. Faça login novamente em /adm para salvar configurações.',
      });
    }

    try {
      const body = parseBody(req.body);
      const patch: Record<string, any> = {};

      if (body.smm && typeof body.smm === 'object') {
        const smmPatch: Record<string, any> = {};
        if (body.smm.apiUrl !== undefined) {
          const validUrl = validatePublicHttpsUrl(body.smm.apiUrl);
          if (!validUrl) {
            return sendJson(res, 400, {
              success: false,
              error: 'URL da API Up Mídias inválida. Informe um endereço HTTPS público válido.',
            });
          }
          smmPatch.apiUrl = validUrl;
        }
        if (body.smm.apiKey !== undefined) {
          smmPatch.apiKey = String(body.smm.apiKey || '').trim().slice(0, 256);
        }
        if (body.smm.serviceIdType !== undefined) {
          const cleanType = String(body.smm.serviceIdType || '').trim().toLowerCase();
          if (cleanType !== 'internal' && cleanType !== 'provider') {
            return sendJson(res, 400, {
              success: false,
              error: 'Tipo de ID do serviço (service_id_type) inválido. Use "internal" ou "provider".',
            });
          }
          smmPatch.serviceIdType = cleanType;
        }
        if (body.smm.enabled !== undefined) smmPatch.enabled = Boolean(body.smm.enabled);
        if (body.smm.balance !== undefined) smmPatch.balance = String(body.smm.balance).slice(0, 40);
        if (body.smm.currency !== undefined) {
          smmPatch.currency = String(body.smm.currency).trim().toUpperCase().slice(0, 12);
        }
        if (body.smm.lastTestedAt !== undefined) {
          smmPatch.lastTestedAt = Number(body.smm.lastTestedAt) || Date.now();
        }
        patch.smm = smmPatch;
      }

      if (body.infinitepay && typeof body.infinitepay === 'object') {
        const inf = body.infinitepay;
        const infPatch: Record<string, any> = {};
        if (inf.merchantName !== undefined) {
          infPatch.merchantName = String(inf.merchantName || 'Social Networks').trim().slice(0, 120);
        }
        if (inf.handle !== undefined) {
          infPatch.handle = sanitizeInfinitePayHandle(inf.handle, 'socialnetworks');
        }
        if (inf.pixKey !== undefined) infPatch.pixKey = String(inf.pixKey || '').trim().slice(0, 120);
        if (inf.pixKeyType !== undefined && ['cnpj', 'cpf', 'email', 'phone', 'random'].includes(inf.pixKeyType)) {
          infPatch.pixKeyType = inf.pixKeyType;
        }
        if (inf.apiKey !== undefined) {
          infPatch.apiKey = inf.apiKey === '' ? '' : sanitizeInfinitePayKey(inf.apiKey);
        }
        if (inf.webhookSecret !== undefined) {
          infPatch.webhookSecret =
            inf.webhookSecret === '' ? '' : sanitizeInfinitePayKey(inf.webhookSecret);
        }
        if (inf.paymentLinkUrl !== undefined) {
          infPatch.paymentLinkUrl = String(inf.paymentLinkUrl || '').trim().slice(0, 300);
        }
        if (inf.checkoutMode !== undefined) {
          infPatch.checkoutMode = inf.checkoutMode === 'modal_qr' ? 'modal_qr' : 'payment_link';
        }
        if (inf.autoVerifyEnabled !== undefined) {
          infPatch.autoVerifyEnabled = Boolean(inf.autoVerifyEnabled);
        }
        if (inf.autoVerifySeconds !== undefined) {
          infPatch.autoVerifySeconds = Math.min(120, Math.max(3, Number(inf.autoVerifySeconds) || 12));
        }
        if (inf.enabled !== undefined) infPatch.enabled = Boolean(inf.enabled);
        patch.infinitepay = infPatch;
      }

      if (body.whatsapp && typeof body.whatsapp === 'object') {
        const waPatch: Record<string, any> = {};
        if (body.whatsapp.number !== undefined) {
          const digits = String(body.whatsapp.number || '').replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 15) {
            return sendJson(res, 400, {
              success: false,
              error: 'Número de WhatsApp inválido. Informe DDI + DDD + número (ex: 5541991945636).',
            });
          }
          waPatch.number = sanitizeWhatsappNumber(digits);
        }
        if (body.whatsapp.message !== undefined) {
          waPatch.message = String(body.whatsapp.message || '').trim().slice(0, 400);
        }
        patch.whatsapp = waPatch;
      }

      if (body.instagramCheck && typeof body.instagramCheck === 'object') {
        const ig = body.instagramCheck;
        const igPatch: Record<string, any> = {};
        if (ig.enabled !== undefined) {
          igPatch.enabled = Boolean(ig.enabled);
        }
        if (ig.apiHost !== undefined) {
          const rawHost = String(ig.apiHost || '').trim();
          if (rawHost === '') {
            igPatch.apiHost = '';
          } else {
            const normalizedHost = normalizeRapidApiHostInput(rawHost);
            if (!normalizedHost) {
              return sendJson(res, 400, {
                success: false,
                error:
                  'Link / Host da API de verificação inválido. Informe um domínio ou URL HTTPS público válido (ex: instagram-scraper-api2.p.rapidapi.com).',
              });
            }
            igPatch.apiHost = normalizedHost;
          }
        }
        if (ig.apiKey !== undefined) {
          igPatch.apiKey = String(ig.apiKey || '').trim().slice(0, 256);
        }
        if (ig.lastTestedAt !== undefined) {
          igPatch.lastTestedAt = Number(ig.lastTestedAt) || Date.now();
        }
        patch.instagramCheck = igPatch;
      }

      if (body.packages !== undefined) {
        if (!Array.isArray(body.packages) || body.packages.length === 0 || body.packages.length > 100) {
          return sendJson(res, 400, {
            success: false,
            error: 'Lista de pacotes inválida. Informe entre 1 e 100 pacotes válidos.',
          });
        }
        const cleanedPackages = sanitizePackagesList(body.packages);
        if (!cleanedPackages || cleanedPackages.length === 0) {
          return sendJson(res, 400, {
            success: false,
            error: 'Nenhum pacote válido encontrado para salvar.',
          });
        }
        patch.packages = cleanedPackages;
      }

      const { settings, driver, dbConnected, dbWarning } = await dbSaveSettings(patch);
      return sendJson(res, 200, {
        success: true,
        settings,
        storageDriver: driver,
        dbConnected,
        ...(dbWarning ? { dbWarning } : {}),
        message: 'Configurações salvas com sucesso no banco de dados!',
      });
    } catch (err: unknown) {
      return sendJson(res, 500, {
        success: false,
        error: `Erro ao salvar configurações no banco: ${formatServerError(err, 'falha inesperada')}`,
      });
    }
  }

  return sendJson(res, 405, {
    success: false,
    error: 'Método não permitido. Use GET, POST ou PUT.',
  });
}
