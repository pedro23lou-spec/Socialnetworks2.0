import { isRequestAuthenticatedAdmin } from './auth.js';
import { dbGetSettings } from './db.js';
import {
  DEFAULT_RAPIDAPI_HOST,
  formatServerError,
  getQueryParam,
  isBlockedPrivateHost,
  normalizeRapidApiHostInput,
  parseBody,
  sendJson,
  ServerlessReq,
  ServerlessRes,
} from './http.js';

export interface InstagramPostItem {
  id: string;
  url: string;
  thumbnail: string;
  thumbnail_proxy?: string;
  is_video: boolean;
}

const ALLOWED_MEDIA_HOST_DOMAINS = ['cdninstagram.com', 'fbcdn.net', 'instagram.com'];
const RESERVED_IG_PATH_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'stories',
  'explore',
  'accounts',
  'direct',
  'about',
  'developer',
  'legal',
  'privacy',
]);

function isAllowedInstagramMediaUrl(rawUrl: string): URL | null {
  if (!rawUrl || rawUrl.length > 2048) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (isBlockedPrivateHost(host)) return null;
    const allowed = ALLOWED_MEDIA_HOST_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    return allowed ? parsed : null;
  } catch {
    return null;
  }
}

function toMediaProxyPath(rawUrl: string): string | undefined {
  const valid = isAllowedInstagramMediaUrl(rawUrl);
  if (!valid) return undefined;
  return `/api/settings?action=instagram-check&media=${encodeURIComponent(valid.toString())}`;
}

export function extractInstagramUsername(rawInput: unknown): {
  username: string | null;
  error?: string;
} {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) {
    return { username: null, error: 'Digite seu @perfil do Instagram para verificar.' };
  }

  let candidate = trimmed;

  if (/^https?:\/\//i.test(trimmed) || /^(www\.)?(instagram\.com|instagr\.am)\//i.test(trimmed)) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(normalized);
      const host = parsed.hostname.toLowerCase();
      if (!host.endsWith('instagram.com') && !host.endsWith('instagr.am')) {
        return { username: null, error: 'Informe um @usuário ou link válido do Instagram.' };
      }
      const segments = parsed.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length === 0) {
        return { username: null, error: 'Informe seu @usuário do Instagram (ex: @seu_perfil).' };
      }
      if (RESERVED_IG_PATH_SEGMENTS.has(segments[0].toLowerCase())) {
        return {
          username: null,
          error:
            'Informe seu @perfil (ex: @seu_usuario) para verificarmos a conta e carregar suas publicações.',
        };
      }
      candidate = segments[0];
    } catch {
      return { username: null, error: 'Link ou @usuário do Instagram inválido.' };
    }
  }

  const cleaned = candidate.replace(/^@+/, '').trim();
  if (!cleaned || !/^[a-zA-Z0-9._]{1,30}$/.test(cleaned)) {
    return {
      username: null,
      error: 'Nome de usuário do Instagram inválido. Use apenas letras, números, ponto e underline.',
    };
  }

  return { username: cleaned.toLowerCase() };
}

function normalizeRapidApiHost(rawHost?: string): string | null {
  return normalizeRapidApiHostInput(String(rawHost || DEFAULT_RAPIDAPI_HOST));
}

async function fetchRapidApiJson(
  url: string,
  options: {
    method: 'GET' | 'POST';
    rapidApiKey: string;
    rapidApiHost: string;
    body?: Record<string, unknown>;
    timeoutMs?: number;
  }
): Promise<{
  ok: boolean;
  status: number;
  data: any;
  error?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);

  try {
    const headers: Record<string, string> = {
      'x-rapidapi-key': options.rapidApiKey,
      'x-rapidapi-host': options.rapidApiHost,
      Accept: 'application/json',
    };
    if (options.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    const resp = await fetch(url, {
      method: options.method,
      headers,
      ...(options.method === 'POST' && options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal,
    });

    const rawText = await resp.text();
    let data: any = null;
    try {
      data = rawText.trim() ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    return {
      ok: resp.ok,
      status: resp.status,
      data,
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      data: null,
      error: isTimeout
        ? 'Tempo limite excedido ao consultar o Instagram. Tente novamente.'
        : `Erro de conexão ao consultar perfil: ${formatServerError(err, 'falha de rede')}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function extractLooterUserObject(payload: any): Record<string, any> | null {
  if (!isPlainObject(payload)) return null;
  if (payload.status === false && !payload.username && !payload.data?.username) {
    return null;
  }

  const candidates = [
    payload?.data?.user,
    payload?.user,
    payload?.data,
    payload,
  ];

  for (const candidate of candidates) {
    if (!isPlainObject(candidate)) continue;
    const hasIdentity = Boolean(
      (typeof candidate.username === 'string' && candidate.username.trim()) ||
        candidate.id ||
        candidate.pk ||
        candidate.profile_pic_url ||
        candidate.profile_pic_url_hd ||
        candidate.edge_owner_to_timeline_media
    );
    if (hasIdentity) {
      return candidate;
    }
  }

  return null;
}

function extractPostsArrayFromPayload(payload: any, userObj?: any): unknown[] {
  const candidates = [
    userObj?.edge_owner_to_timeline_media?.edges,
    payload?.edge_owner_to_timeline_media?.edges,
    payload?.data?.edge_owner_to_timeline_media?.edges,
    payload?.user?.edge_owner_to_timeline_media?.edges,
    payload?.data?.user?.edge_owner_to_timeline_media?.edges,
    userObj?.items,
    userObj?.posts,
    payload?.response?.body?.items,
    payload?.data?.items,
    payload?.data?.posts,
    payload?.data?.edges,
    payload?.data?.data?.items,
    payload?.data?.data?.edges,
    payload?.items,
    payload?.posts,
    payload?.edges,
  ];

  for (const arr of candidates) {
    if (Array.isArray(arr) && arr.length > 0) {
      return arr;
    }
  }
  return [];
}

function normalizeRawPostItem(rawInput: any): InstagramPostItem | null {
  const item = rawInput?.node && typeof rawInput.node === 'object' ? rawInput.node : rawInput;
  if (!item || typeof item !== 'object') return null;

  const shortcode = String(item.code || item.shortcode || '').trim();
  const isVideo = Boolean(
    item.is_video === true ||
      item.media_type === 2 ||
      item.media_type === 'VIDEO' ||
      item.product_type === 'clips' ||
      item.is_reel === true ||
      item.video_url ||
      (Array.isArray(item.video_versions) && item.video_versions.length > 0) ||
      item.__typename === 'GraphVideo'
  );

  let postUrl = '';
  const candidateUrl = String(item.url || item.permalink || item.link || '').trim();
  if (/^https?:\/\/(www\.)?(instagram\.com|instagr\.am)\//i.test(candidateUrl)) {
    postUrl = candidateUrl;
  } else if (shortcode && /^[a-zA-Z0-9_-]{3,40}$/.test(shortcode)) {
    const isReel = item.product_type === 'clips' || item.is_reel === true || item.media_type === 'REEL';
    const segment = isReel ? 'reel' : 'p';
    postUrl = `https://www.instagram.com/${segment}/${shortcode}/`;
  }

  if (!postUrl) return null;

  const rawThumb = String(
    item.thumbnail_url ||
      item.display_url ||
      item.thumbnail_src ||
      item.image_url ||
      item.cover_media?.cropped_image_version?.url ||
      item.image_versions2?.candidates?.[0]?.url ||
      item.display_resources?.[item.display_resources.length - 1]?.src ||
      item.display_resources?.[0]?.src ||
      item.carousel_media?.[0]?.image_versions2?.candidates?.[0]?.url ||
      item.carousel_media?.[0]?.thumbnail_url ||
      item.carousel_media?.[0]?.display_url ||
      item.edge_sidecar_to_children?.edges?.[0]?.node?.display_url ||
      item.edge_sidecar_to_children?.edges?.[0]?.node?.thumbnail_src ||
      ''
  ).trim();

  const safeThumbUrl = rawThumb && isAllowedInstagramMediaUrl(rawThumb) ? rawThumb : '';
  const proxyThumb = safeThumbUrl ? toMediaProxyPath(safeThumbUrl) : undefined;
  const id = String(item.id || item.pk || shortcode || postUrl).trim();

  return {
    id,
    url: postUrl,
    thumbnail: safeThumbUrl,
    ...(proxyThumb ? { thumbnail_proxy: proxyThumb } : {}),
    is_video: isVideo,
  };
}

function extractPostList(rawItems: unknown[]): InstagramPostItem[] {
  const seenUrls = new Set<string>();
  const posts: InstagramPostItem[] = [];

  for (const raw of rawItems) {
    const normalized = normalizeRawPostItem(raw);
    if (!normalized || seenUrls.has(normalized.url)) continue;
    seenUrls.add(normalized.url);
    posts.push(normalized);
    if (posts.length >= 12) break;
  }

  return posts;
}

async function handleMediaProxy(rawMediaUrl: string, res: ServerlessRes) {
  const validUrl = isAllowedInstagramMediaUrl(rawMediaUrl);
  if (!validUrl) {
    return sendJson(res, 400, {
      success: false,
      error: 'URL de mídia não permitida.',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);

  try {
    const upstream = await fetch(validUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SocialNetworksImageProxy/1.0)',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
      redirect: 'error',
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return sendJson(res, 502, {
        success: false,
        error: 'Não foi possível carregar a imagem.',
      });
    }

    const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      return sendJson(res, 415, {
        success: false,
        error: 'Conteúdo retornado não é uma imagem válida.',
      });
    }

    const arrBuf = await upstream.arrayBuffer();
    if (arrBuf.byteLength > 3 * 1024 * 1024) {
      return sendJson(res, 413, {
        success: false,
        error: 'Imagem excede o limite permitido.',
      });
    }

    res.setHeader('Content-Type', contentType.split(';')[0]);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200);
    return res.end?.(Buffer.from(arrBuf));
  } catch {
    return sendJson(res, 502, {
      success: false,
      error: 'Falha ao obter miniatura do Instagram.',
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function handleInstagramCheck(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      error: 'Método não permitido. Use GET ou POST.',
    });
  }

  const mediaUrl = getQueryParam(req, 'media');
  if (req.method === 'GET' && mediaUrl) {
    return handleMediaProxy(mediaUrl, res);
  }

  try {
    const body = req.method === 'POST' ? parseBody(req.body) : {};
    const isTestMode = Boolean(body.testMode || getQueryParam(req, 'test') === '1');
    const adminAuth = isRequestAuthenticatedAdmin(req);

    if (isTestMode && !adminAuth.authenticated) {
      return sendJson(res, 401, {
        success: false,
        requiresReauth: true,
        error: 'Autenticação de administrador necessária para testar a API de verificação.',
      });
    }

    const rawTarget =
      getQueryParam(req, 'username') ||
      getQueryParam(req, 'user') ||
      body.username ||
      body.target ||
      body.profile ||
      '';

    const extracted = extractInstagramUsername(rawTarget);
    if (!extracted.username) {
      return sendJson(res, 400, {
        success: false,
        error: extracted.error || 'Informe um @usuário válido do Instagram.',
      });
    }
    const username = extracted.username;

    let dbIgConfig: { enabled?: boolean; apiHost?: string; apiKey?: string } | null = null;
    try {
      const { settings } = await dbGetSettings();
      if (settings?.instagramCheck) {
        dbIgConfig = settings.instagramCheck;
      }
    } catch {
      // Fall back to environment variables if DB read fails transiently
      dbIgConfig = null;
    }

    if (!isTestMode && dbIgConfig && dbIgConfig.enabled === false) {
      return sendJson(res, 200, {
        success: false,
        disabled: true,
        code: 'VERIFICATION_DISABLED',
        error: 'A verificação de perfil está desativada nas configurações da loja.',
      });
    }

    // Only authenticated admin testMode may supply temporary unsaved host/key overrides
    const overrideHostRaw =
      isTestMode && adminAuth.authenticated && typeof body.apiHost === 'string'
        ? body.apiHost.trim()
        : '';
    const overrideKeyRaw =
      isTestMode && adminAuth.authenticated && typeof body.apiKey === 'string'
        ? body.apiKey.trim()
        : '';

    if (overrideHostRaw && !normalizeRapidApiHostInput(overrideHostRaw)) {
      return sendJson(res, 400, {
        success: false,
        code: 'INVALID_RAPIDAPI_HOST',
        error:
          'Link / Host da API inválido. Informe um domínio ou URL HTTPS público válido (ex: instagram-scraper-api2.p.rapidapi.com).',
      });
    }

    const dbKey = String(dbIgConfig?.apiKey || '').trim();
    const envKey = String(process.env.RAPIDAPI_KEY || '').trim();
    const rapidApiKey = overrideKeyRaw || dbKey || envKey;

    if (!rapidApiKey) {
      return sendJson(res, 503, {
        success: false,
        code: 'RAPIDAPI_NOT_CONFIGURED',
        error:
          'A consulta de perfil aguarda a configuração da chave X-RapidAPI-Key no Painel ADM ou na variável RAPIDAPI_KEY.',
      });
    }

    const dbHost = String(dbIgConfig?.apiHost || '').trim();
    const envHost = String(process.env.RAPIDAPI_HOST || '').trim();
    const chosenHostInput = overrideHostRaw || dbHost || envHost || DEFAULT_RAPIDAPI_HOST;
    const rapidApiHost = normalizeRapidApiHost(chosenHostInput);
    if (!rapidApiHost) {
      return sendJson(res, 500, {
        success: false,
        code: 'INVALID_RAPIDAPI_HOST',
        error: 'O host da API de verificação configurado é inválido.',
      });
    }

    const isRocketApi = rapidApiHost.includes('rocketapi');
    const isInstagramLooter =
      rapidApiHost.includes('instagram-looter') || rapidApiHost.includes('looter');

    let userObj: any = null;
    let rawPostCandidates: unknown[] = [];

    if (isRocketApi) {
      const infoRes = await fetchRapidApiJson(
        `https://${rapidApiHost}/instagram/user/get_info`,
        {
          method: 'POST',
          rapidApiKey,
          rapidApiHost,
          body: { username },
        }
      );

      if (infoRes.error) {
        return sendJson(res, infoRes.status || 502, {
          success: false,
          error: infoRes.error,
        });
      }

      if (infoRes.status === 401 || infoRes.status === 403) {
        return sendJson(res, 502, {
          success: false,
          error: 'Chave RAPIDAPI_KEY recusada pelo provedor de consulta.',
        });
      }

      if (infoRes.status === 429) {
        return sendJson(res, 429, {
          success: false,
          error: 'Limite de consultas atingido no momento. Tente novamente em instantes.',
        });
      }

      userObj =
        infoRes.data?.response?.body?.data?.user ||
        infoRes.data?.response?.body?.user ||
        infoRes.data?.data?.user ||
        infoRes.data?.user ||
        infoRes.data?.data ||
        null;

      const bodyStatus = infoRes.data?.response?.status_code;
      if (infoRes.status === 404 || bodyStatus === 404 || !userObj || !userObj.username) {
        return sendJson(res, 404, {
          success: false,
          error: `Perfil @${username} não encontrado no Instagram. Verifique a digitação.`,
        });
      }

      const inlineEdges = userObj?.edge_owner_to_timeline_media?.edges;
      if (Array.isArray(inlineEdges)) {
        rawPostCandidates = inlineEdges;
      }

      const isPrivate = Boolean(userObj.is_private);
      const userId = userObj.id || userObj.pk;
      if (!isPrivate && rawPostCandidates.length < 12 && userId) {
        const mediaRes = await fetchRapidApiJson(
          `https://${rapidApiHost}/instagram/user/get_media`,
          {
            method: 'POST',
            rapidApiKey,
            rapidApiHost,
            body: { id: Number(userId) || String(userId), count: 12 },
          }
        );
        const fetchedItems = extractPostsArrayFromPayload(mediaRes.data, null);
        if (fetchedItems.length > 0) {
          rawPostCandidates = fetchedItems;
        }
      }
    } else if (isInstagramLooter) {
      // Instagram Looter (instagram-looter2.p.rapidapi.com)
      const profileEndpoints = [
        `https://${rapidApiHost}/profile?username=${encodeURIComponent(username)}`,
        `https://${rapidApiHost}/user-info?username=${encodeURIComponent(username)}`,
        `https://${rapidApiHost}/profile2?username=${encodeURIComponent(username)}`,
      ];

      let infoRes: { ok: boolean; status: number; data: any; error?: string } | null = null;
      let explicitUserNotFound = false;

      for (const endpointUrl of profileEndpoints) {
        const attempt = await fetchRapidApiJson(endpointUrl, {
          method: 'GET',
          rapidApiKey,
          rapidApiHost,
        });
        infoRes = attempt;

        if (attempt.error) {
          return sendJson(res, attempt.status || 502, {
            success: false,
            error: attempt.error,
          });
        }

        if (attempt.status === 401 || attempt.status === 403) {
          return sendJson(res, 502, {
            success: false,
            error: 'Chave RAPIDAPI_KEY recusada pelo provedor de consulta.',
          });
        }

        if (attempt.status === 429) {
          return sendJson(res, 429, {
            success: false,
            error: 'Limite de consultas atingido no momento. Tente novamente em instantes.',
          });
        }

        const candidateUser = extractLooterUserObject(attempt.data);
        if (candidateUser) {
          userObj = candidateUser;
          break;
        }

        const upstreamMsg = String(
          attempt.data?.message || attempt.data?.detail || attempt.data?.error || ''
        ).toLowerCase();
        const isEndpointMissing =
          upstreamMsg.includes('endpoint') ||
          upstreamMsg.includes('route') ||
          upstreamMsg.includes('no api');
        if (
          !isEndpointMissing &&
          (upstreamMsg.includes('user not found') ||
            upstreamMsg.includes('username not found') ||
            upstreamMsg.includes('no user found') ||
            upstreamMsg.includes('user does not exist') ||
            upstreamMsg.includes('doesn\'t exist') ||
            upstreamMsg.includes('não encontrado') ||
            (attempt.data?.status === false && upstreamMsg.includes('not found')))
        ) {
          explicitUserNotFound = true;
          break;
        }
      }

      if (explicitUserNotFound || !userObj) {
        return sendJson(res, 404, {
          success: false,
          error: `Perfil @${username} não encontrado no Instagram. Verifique se o @ está correto.`,
        });
      }

      rawPostCandidates = extractPostsArrayFromPayload(infoRes?.data, userObj);

      const isPrivate = Boolean(userObj.is_private);
      const resolvedHandle = String(userObj.username || username).trim().replace(/^@+/, '');
      const userId = userObj.id || userObj.pk;

      if (!isPrivate && rawPostCandidates.length === 0) {
        const postsEndpoints = [
          `https://${rapidApiHost}/user-posts?username=${encodeURIComponent(resolvedHandle)}`,
          ...(userId
            ? [`https://${rapidApiHost}/user-feeds?id=${encodeURIComponent(String(userId))}&count=12`]
            : []),
        ];

        for (const postsUrl of postsEndpoints) {
          const postsRes = await fetchRapidApiJson(postsUrl, {
            method: 'GET',
            rapidApiKey,
            rapidApiHost,
          });
          if (postsRes.status === 401 || postsRes.status === 403 || postsRes.status === 429) {
            break;
          }
          const fetchedItems = extractPostsArrayFromPayload(postsRes.data, null);
          if (fetchedItems.length > 0) {
            rawPostCandidates = fetchedItems;
            break;
          }
        }
      }
    } else {
      // Instagram Scraper API2 (v1/info + v1/posts)
      const infoRes = await fetchRapidApiJson(
        `https://${rapidApiHost}/v1/info?username_or_id_or_url=${encodeURIComponent(username)}`,
        {
          method: 'GET',
          rapidApiKey,
          rapidApiHost,
        }
      );

      if (infoRes.error) {
        return sendJson(res, infoRes.status || 502, {
          success: false,
          error: infoRes.error,
        });
      }

      if (infoRes.status === 401 || infoRes.status === 403) {
        return sendJson(res, 502, {
          success: false,
          error: 'Chave RAPIDAPI_KEY recusada pelo provedor de consulta.',
        });
      }

      if (infoRes.status === 429) {
        return sendJson(res, 429, {
          success: false,
          error: 'Limite de consultas atingido no momento. Tente novamente em instantes.',
        });
      }

      userObj = infoRes.data?.data || infoRes.data?.user || infoRes.data || null;
      const upstreamDetail = String(
        infoRes.data?.detail || infoRes.data?.message || infoRes.data?.error || ''
      ).toLowerCase();

      if (
        infoRes.status === 404 ||
        upstreamDetail.includes('not found') ||
        upstreamDetail.includes('não encontrado') ||
        !userObj ||
        typeof userObj !== 'object' ||
        (!userObj.username && !userObj.id && !userObj.pk)
      ) {
        return sendJson(res, 404, {
          success: false,
          error: `Perfil @${username} não encontrado no Instagram. Verifique se o @ está correto.`,
        });
      }

      const isPrivate = Boolean(userObj.is_private);
      if (!isPrivate) {
        let postsRes = await fetchRapidApiJson(
          `https://${rapidApiHost}/v1/posts?username_or_id_or_url=${encodeURIComponent(
            userObj.username || username
          )}`,
          {
            method: 'GET',
            rapidApiKey,
            rapidApiHost,
          }
        );

        if (postsRes.status === 404) {
          postsRes = await fetchRapidApiJson(
            `https://${rapidApiHost}/v1.2/posts?username_or_id_or_url=${encodeURIComponent(
              userObj.username || username
            )}`,
            {
              method: 'GET',
              rapidApiKey,
              rapidApiHost,
            }
          );
        }

        const fetchedItems = extractPostsArrayFromPayload(postsRes.data, null);
        if (fetchedItems.length > 0) {
          rawPostCandidates = fetchedItems;
        }
      }
    }

    const cleanUsername = String(userObj.username || username).trim().replace(/^@+/, '');
    const fullName = String(userObj.full_name || userObj.name || cleanUsername).trim();
    const isPrivate = Boolean(userObj.is_private);

    const rawAvatar = String(
      userObj.hd_profile_pic_url_info?.url ||
        userObj.hd_profile_pic_versions?.[0]?.url ||
        userObj.profile_pic_url_hd ||
        userObj.profile_pic_url ||
        userObj.profile_picture ||
        userObj.avatar_url ||
        ''
    ).trim();
    const avatarUrl = rawAvatar && isAllowedInstagramMediaUrl(rawAvatar) ? rawAvatar : '';
    const avatarProxyUrl = avatarUrl ? toMediaProxyPath(avatarUrl) : undefined;

    const rawFollowersCount =
      userObj.follower_count ??
      userObj.followers_count ??
      userObj.edge_followed_by?.count ??
      userObj.followed_by_count ??
      userObj.user?.edge_followed_by?.count;
    const parsedFollowersCount =
      rawFollowersCount !== undefined && rawFollowersCount !== null && rawFollowersCount !== ''
        ? Math.max(0, Math.round(Number(rawFollowersCount)))
        : undefined;
    const followersCount =
      parsedFollowersCount !== undefined && Number.isFinite(parsedFollowersCount)
        ? parsedFollowersCount
        : undefined;

    const posts = isPrivate ? [] : extractPostList(rawPostCandidates);

    return sendJson(res, 200, {
      success: true,
      username: cleanUsername,
      name: fullName,
      avatar: avatarUrl,
      ...(avatarProxyUrl ? { avatar_proxy_url: avatarProxyUrl } : {}),
      is_private: isPrivate,
      ...(followersCount !== undefined ? { followers_count: followersCount } : {}),
      ...(isTestMode ? { resolvedHost: rapidApiHost, postsCount: posts.length } : {}),
      profile: {
        username: cleanUsername,
        full_name: fullName,
        avatar_url: avatarUrl,
        ...(avatarProxyUrl ? { avatar_proxy_url: avatarProxyUrl } : {}),
        is_private: isPrivate,
        ...(followersCount !== undefined ? { followers_count: followersCount } : {}),
      },
      posts,
    });
  } catch (err: unknown) {
    return sendJson(res, 500, {
      success: false,
      error: `Erro ao verificar perfil do Instagram: ${formatServerError(err, 'falha inesperada')}`,
    });
  }
}
