import { getSupabaseClient } from './supabaseService';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { formatError, safeDisplayText } from '../utils/formatError';
import {
  clearInMemoryServerToken,
  getAdminAuthHeaders,
  getInMemoryServerToken,
  hasInMemoryServerToken,
  setInMemoryServerToken,
} from './adminTokenStore';

export {
  clearInMemoryServerToken,
  getAdminAuthHeaders,
  hasInMemoryServerToken,
};

const ADMIN_CREDENTIALS_STORAGE_KEY = 'social_networks_admin_credentials_v1';
const PBKDF2_ITERATIONS = 100_000;

// Initial fallback credentials when no custom credentials have been saved yet
// (username: "admin", salted PBKDF2-SHA256 digest of initial PIN "7782")
const INITIAL_FALLBACK_USERNAME = 'admin';
const INITIAL_FALLBACK_SALT_HEX = '3c7e9a1b5d2f8046e1a3c5f724680ace';
const INITIAL_FALLBACK_HASH_HEX =
  'c1c70793edb1586ab24214d5d9d0f6868825e6c495ad06d8a7fe92b46afb3936';

export interface StoredAdminCredential {
  username: string;
  salt: string;
  hash: string;
  iterations: number;
  algorithm: 'PBKDF2-SHA256';
  updatedAt: string;
}

export interface AdminCredentialInfo {
  username: string;
  isCustom: boolean;
  updatedAt: string | null;
  storageSource: 'postgres' | 'server' | 'supabase' | 'local' | 'default';
  envManaged?: boolean;
  dbConnected?: boolean;
  dbWarning?: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(
  password: string,
  saltHex: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Ambiente sem suporte a criptografia segura do navegador (Web Crypto).');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function generateRandomSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateCredentialInputs(
  username: string,
  password: string,
  confirmPassword: string
): string | null {
  const cleanUser = normalizeUsername(username);
  const cleanPass = password.trim();
  const cleanConfirm = confirmPassword.trim();

  if (cleanUser.length < 3 || cleanUser.length > 50) {
    return 'O usuário deve ter entre 3 e 50 caracteres.';
  }
  if (!/^[a-z0-9._-]+$/.test(cleanUser)) {
    return 'Use apenas letras, números, ponto (.), traço (-) ou underline (_) no usuário.';
  }
  if (cleanPass.length < 4 || cleanPass.length > 128) {
    return 'A nova senha / PIN deve ter entre 4 e 128 caracteres.';
  }
  if (cleanPass !== cleanConfirm) {
    return 'A confirmação da senha não confere com a nova senha digitada.';
  }
  return null;
}

function getLocalStoredCredential(): StoredAdminCredential | null {
  try {
    const raw = localStorage.getItem(ADMIN_CREDENTIALS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.username === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.username.length > 0 &&
      parsed.salt.length >= 16 &&
      parsed.hash.length === 64
    ) {
      return {
        username: normalizeUsername(parsed.username),
        salt: parsed.salt,
        hash: parsed.hash,
        iterations: Number(parsed.iterations) || PBKDF2_ITERATIONS,
        algorithm: 'PBKDF2-SHA256',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // ignore corrupted local record
  }
  return null;
}

function setLocalStoredCredential(record: StoredAdminCredential): void {
  try {
    localStorage.setItem(ADMIN_CREDENTIALS_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

async function fetchSupabaseCredential(): Promise<StoredAdminCredential | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('admin_config')
      .select('username, salt, password_hash, iterations, updated_at')
      .eq('id', 'primary')
      .maybeSingle();

    if (!error && data && data.username && data.salt && data.password_hash) {
      const record: StoredAdminCredential = {
        username: normalizeUsername(String(data.username)),
        salt: String(data.salt),
        hash: String(data.password_hash),
        iterations: Number(data.iterations) || PBKDF2_ITERATIONS,
        algorithm: 'PBKDF2-SHA256',
        updatedAt: data.updated_at ? String(data.updated_at) : new Date().toISOString(),
      };
      setLocalStoredCredential(record);
      return record;
    }
  } catch {
    // Supabase table may not exist yet; fall back cleanly
  }
  return null;
}

async function saveSupabaseCredential(record: StoredAdminCredential): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { error } = await client.from('admin_config').upsert([
      {
        id: 'primary',
        username: record.username,
        salt: record.salt,
        password_hash: record.hash,
        iterations: record.iterations,
        updated_at: record.updatedAt,
      },
    ]);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Verifies admin login credentials.
 * Uses the Express/Vercel Serverless backend API when available,
 * and falls back safely to salted PBKDF2-SHA256 verification if the API is unreachable.
 */
export async function verifyAdminLogin(
  username: string,
  password: string
): Promise<{
  success: boolean;
  username?: string;
  hasServerToken?: boolean;
  dbConnected?: boolean;
  dbWarning?: string;
  error?: string;
}> {
  const cleanUser = normalizeUsername(username);
  const cleanPass = password.trim();

  if (!cleanUser || !cleanPass) {
    return { success: false, error: 'Informe o usuário e a senha para entrar.' };
  }

  // 1. Server-side verification (/api/admin/login on Vercel Serverless & Express)
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username: cleanUser, password: cleanPass }),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.isJson && parsed.data) {
      if (parsed.ok && parsed.data.success) {
        if (typeof parsed.data.token === 'string' && parsed.data.token.length > 0) {
          setInMemoryServerToken(parsed.data.token);
        }
        return {
          success: true,
          username: safeDisplayText(parsed.data.username, cleanUser),
          hasServerToken: hasInMemoryServerToken(),
          dbConnected:
            typeof parsed.data.dbConnected === 'boolean' ? parsed.data.dbConnected : undefined,
          dbWarning: parsed.data.dbWarning
            ? formatError(parsed.data.dbWarning, '')
            : undefined,
        };
      }
      return {
        success: false,
        error: formatError(
          parsed.data.error ?? parsed.errorMessage,
          'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.'
        ),
      };
    }
  } catch {
    // Offline fallback — fall through to client-side salted PBKDF2 check
  }

  // 2. Static SPA fallback: check Supabase (if enabled) -> localStorage -> initial fallback hash
  const cloudCred = await fetchSupabaseCredential();
  const activeCred = cloudCred || getLocalStoredCredential();

  if (activeCred) {
    const derived = await derivePbkdf2Hex(cleanPass, activeCred.salt, activeCred.iterations);
    if (cleanUser === activeCred.username && constantTimeEqual(derived, activeCred.hash)) {
      return { success: true, username: activeCred.username };
    }
    return {
      success: false,
      error: 'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.',
    };
  }

  // 3. Initial default fallback (only active before any custom credential is saved)
  const fallbackDerived = await derivePbkdf2Hex(
    cleanPass,
    INITIAL_FALLBACK_SALT_HEX,
    PBKDF2_ITERATIONS
  );
  if (
    cleanUser === INITIAL_FALLBACK_USERNAME &&
    constantTimeEqual(fallbackDerived, INITIAL_FALLBACK_HASH_HEX)
  ) {
    return { success: true, username: INITIAL_FALLBACK_USERNAME };
  }

  return {
    success: false,
    error: 'Usuário ou senha/PIN incorretos. Verifique suas credenciais de administrador.',
  };
}

/**
 * Fetches metadata about the currently active admin credentials (never returns password or hash).
 */
export async function getAdminCredentialInfo(): Promise<AdminCredentialInfo> {
  const activeToken = getInMemoryServerToken();
  if (activeToken) {
    try {
      const res = await fetch('/api/admin/credentials', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.ok && parsed.data?.success) {
        const driver = parsed.data.storageDriver;
        const source: AdminCredentialInfo['storageSource'] = !parsed.data.isCustom
          ? 'default'
          : driver === 'postgres'
          ? 'postgres'
          : driver === 'supabase'
          ? 'supabase'
          : 'server';
        return {
          username: safeDisplayText(parsed.data.username, INITIAL_FALLBACK_USERNAME),
          isCustom: Boolean(parsed.data.isCustom),
          updatedAt: parsed.data.updatedAt ? safeDisplayText(parsed.data.updatedAt, '') || null : null,
          storageSource: source,
          envManaged: Boolean(parsed.data.envManaged),
          dbConnected:
            typeof parsed.data.dbConnected === 'boolean' ? parsed.data.dbConnected : undefined,
          dbWarning: parsed.data.dbWarning ? formatError(parsed.data.dbWarning, '') : undefined,
        };
      }
    } catch {
      // fall through
    }
  }

  const cloudCred = await fetchSupabaseCredential();
  if (cloudCred) {
    return {
      username: cloudCred.username,
      isCustom: true,
      updatedAt: cloudCred.updatedAt,
      storageSource: 'supabase',
    };
  }

  const localCred = getLocalStoredCredential();
  if (localCred) {
    return {
      username: localCred.username,
      isCustom: true,
      updatedAt: localCred.updatedAt,
      storageSource: 'local',
    };
  }

  return {
    username: INITIAL_FALLBACK_USERNAME,
    isCustom: false,
    updatedAt: null,
    storageSource: 'default',
  };
}

/**
 * Saves new admin credentials persistently using salted password hashing.
 * Immediately invalidates the initial fallback (admin / 7782).
 */
export async function saveAdminCredentials(params: {
  newUsername: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{
  success: boolean;
  requiresReauth?: boolean;
  info?: AdminCredentialInfo;
  savedToSupabase?: boolean;
  error?: string;
}> {
  const validationError = validateCredentialInputs(
    params.newUsername,
    params.newPassword,
    params.confirmPassword
  );
  if (validationError) {
    return { success: false, error: validationError };
  }

  const cleanUser = normalizeUsername(params.newUsername);
  const cleanPass = params.newPassword.trim();
  const updatedAt = new Date().toISOString();

  // 1. Save on the backend database first (/api/admin/credentials)
  let serverSaved = false;
  let serverDriver: string | undefined;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getAdminAuthHeaders(),
    };

    const res = await fetch('/api/admin/credentials', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        newUsername: cleanUser,
        newPassword: cleanPass,
        confirmPassword: params.confirmPassword.trim(),
      }),
    });

    const parsed = await safeParseJsonResponse(res);
    if (parsed.isJson && parsed.data) {
      if (parsed.status === 401) {
        return {
          success: false,
          requiresReauth: true,
          error: formatError(
            parsed.data.error ?? parsed.errorMessage,
            'Sua sessão foi recarregada. Faça login novamente em /adm para confirmar a alteração de credenciais.'
          ),
        };
      }
      if (!parsed.ok || !parsed.data.success) {
        return {
          success: false,
          error: formatError(
            parsed.data.error ?? parsed.errorMessage,
            'Não foi possível atualizar as credenciais no banco de dados.'
          ),
        };
      }
      if (typeof parsed.data.token === 'string' && parsed.data.token.length > 0) {
        setInMemoryServerToken(parsed.data.token);
      }
      serverSaved = true;
      serverDriver = parsed.data.storageDriver;
    } else if (hasInMemoryServerToken() || !parsed.ok) {
      return {
        success: false,
        error: formatError(
          parsed.errorMessage,
          'O servidor retornou uma resposta inválida ao salvar as credenciais no banco.'
        ),
      };
    }
  } catch (err: unknown) {
    if (hasInMemoryServerToken()) {
      return {
        success: false,
        error: formatError(err, 'Falha de comunicação ao salvar as credenciais no servidor.'),
      };
    }
    // Offline fallback — continue saving hashed credentials locally & to Supabase
  }

  // 2. Also keep client PBKDF2 hash cache in sync (if offline/Supabase client mode is active)
  const salt = generateRandomSaltHex(16);
  const hash = await derivePbkdf2Hex(cleanPass, salt, PBKDF2_ITERATIONS);
  const record: StoredAdminCredential = {
    username: cleanUser,
    salt,
    hash,
    iterations: PBKDF2_ITERATIONS,
    algorithm: 'PBKDF2-SHA256',
    updatedAt,
  };

  setLocalStoredCredential(record);
  const savedToSupabase = await saveSupabaseCredential(record);

  const storageSource: AdminCredentialInfo['storageSource'] = serverSaved
    ? serverDriver === 'postgres'
      ? 'postgres'
      : serverDriver === 'supabase'
      ? 'supabase'
      : 'server'
    : savedToSupabase
    ? 'supabase'
    : 'local';

  return {
    success: true,
    savedToSupabase: savedToSupabase || serverDriver === 'supabase',
    info: {
      username: cleanUser,
      isCustom: true,
      updatedAt,
      storageSource,
    },
  };
}

/**
 * Invalidates the active server session token on logout.
 */
export async function logoutAdminSession(): Promise<void> {
  const token = getInMemoryServerToken();
  clearInMemoryServerToken();
  if (!token) return;

  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network errors during logout
  }
}
