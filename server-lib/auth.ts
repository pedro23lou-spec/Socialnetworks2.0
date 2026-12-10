import crypto from 'crypto';
import { headerValue, ServerlessReq } from './http.js';

// Initial fallback credentials (active ONLY when no DB record AND no ADMIN_PASSWORD env exist)
// Salted PBKDF2-SHA256 digest matching the initial setup admin / 7782 (no plaintext password literal)
export const INITIAL_FALLBACK_USERNAME = 'admin';
const INITIAL_FALLBACK_SALT_HEX = '3c7e9a1b5d2f8046e1a3c5f724680ace';
const INITIAL_FALLBACK_HASH_HEX =
  'c1c70793edb1586ab24214d5d9d0f6868825e6c495ad06d8a7fe92b46afb3936';
const INITIAL_PBKDF2_ITERATIONS = 100_000;

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory random fallback secret when no env var exists (safe per-instance key)
let cachedEphemeralSecret: string | null = null;

function getSessionSigningSecret(): string {
  const envSecret = String(
    process.env.ADMIN_SESSION_SECRET ||
      process.env.INFINITEPAY_WEBHOOK_SECRET ||
      ''
  ).trim();
  if (envSecret.length >= 16) return envSecret;

  // Derive deterministic HMAC key from DB URL or Vercel deployment identity if present so
  // stateless tokens survive across multiple Vercel serverless instances without storing secrets in code.
  const dbSeed = String(
    process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      ''
  ).trim();
  if (dbSeed.length >= 16) {
    return crypto
      .createHash('sha256')
      .update(`social-adm-session-v1:${dbSeed}`)
      .digest('hex');
  }

  const vercelSeed = [
    process.env.VERCEL_PROJECT_ID,
    process.env.VERCEL_ORG_ID,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_GIT_COMMIT_SHA,
    process.env.VERCEL_URL,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(':');
  if (vercelSeed.length >= 6) {
    return crypto
      .createHash('sha256')
      .update(`social-adm-vercel-v1:${vercelSeed}`)
      .digest('hex');
  }

  if (!cachedEphemeralSecret) {
    cachedEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedEphemeralSecret;
}

export function normalizeAdminUsername(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function validateNewAdminCredentials(
  username: string,
  password: string,
  confirmPassword?: string
): string | null {
  const cleanUser = normalizeAdminUsername(username);
  const cleanPass = String(password || '').trim();

  if (cleanUser.length < 3 || cleanUser.length > 50) {
    return 'O usuário deve ter entre 3 e 50 caracteres.';
  }
  if (!/^[a-z0-9._-]+$/.test(cleanUser)) {
    return 'Use apenas letras, números, ponto (.), traço (-) ou underline (_) no usuário.';
  }
  if (cleanPass.length < 4 || cleanPass.length > 128) {
    return 'A nova senha / PIN deve ter entre 4 e 128 caracteres.';
  }
  if (confirmPassword !== undefined && cleanPass !== String(confirmPassword).trim()) {
    return 'A confirmação da senha não confere com a nova senha digitada.';
  }
  return null;
}

export function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function safeHexEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function safeUtf8Equal(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyStoredPassword(
  password: string,
  stored: { salt: string; hash: string; algorithm?: string; iterations?: number }
): boolean {
  try {
    const algo = String(stored.algorithm || '').toLowerCase();
    if (algo.includes('pbkdf2') || stored.hash.length === 64) {
      const iterations = Number(stored.iterations) || INITIAL_PBKDF2_ITERATIONS;
      const saltBuf = Buffer.from(stored.salt, 'hex');
      const derived = crypto
        .pbkdf2Sync(password, saltBuf, iterations, 32, 'sha256')
        .toString('hex');
      return safeHexEqual(derived, stored.hash);
    }

    const derived = crypto.scryptSync(password, stored.salt, 64).toString('hex');
    return safeHexEqual(derived, stored.hash);
  } catch {
    return false;
  }
}

export function verifyInitialFallbackCredentials(username: string, password: string): boolean {
  if (normalizeAdminUsername(username) !== INITIAL_FALLBACK_USERNAME) {
    return false;
  }
  const saltBuf = Buffer.from(INITIAL_FALLBACK_SALT_HEX, 'hex');
  const derived = crypto
    .pbkdf2Sync(password, saltBuf, INITIAL_PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return safeHexEqual(derived, INITIAL_FALLBACK_HASH_HEX);
}

export function getEnvAdminOverride(): { username: string; password: string } | null {
  const envUser = normalizeAdminUsername(process.env.ADMIN_USER || 'admin');
  const envPass = String(process.env.ADMIN_PASSWORD || '').trim();
  if (!envPass) return null;
  return { username: envUser || 'admin', password: envPass };
}

// Stateless HMAC-SHA256 signed Bearer tokens (works seamlessly across Vercel Serverless instances)
const revokedTokenJtis = new Set<string>();

export function issueAdminToken(username: string): string {
  const now = Date.now();
  const payload = {
    sub: normalizeAdminUsername(username),
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyAdminToken(token: string): { valid: boolean; username?: string; jti?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { valid: false };

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!safeUtf8Equal(providedSig, expectedSig)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return { valid: false };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false };
    }
    if (parsed.jti && revokedTokenJtis.has(String(parsed.jti))) {
      return { valid: false };
    }
    return { valid: true, username: parsed.sub, jti: parsed.jti ? String(parsed.jti) : undefined };
  } catch {
    return { valid: false };
  }
}

export function revokeAdminToken(token: string): void {
  const verified = verifyAdminToken(token);
  if (verified.valid && verified.jti) {
    revokedTokenJtis.add(verified.jti);
  }
}

export function extractBearerToken(req: ServerlessReq): string {
  const authHeader = headerValue(req?.headers, 'authorization');
  if (!authHeader.toLowerCase().startsWith('bearer ')) return '';
  return authHeader.slice(7).trim();
}

export function isRequestAuthenticatedAdmin(req: ServerlessReq): {
  authenticated: boolean;
  username?: string;
} {
  const token = extractBearerToken(req);
  if (!token) return { authenticated: false };
  const verified = verifyAdminToken(token);
  return verified.valid
    ? { authenticated: true, username: verified.username }
    : { authenticated: false };
}

// Simple per-instance login rate limiter (max 10 failed attempts per IP in 15 min)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(req: ServerlessReq): string {
  const forwarded = headerValue(req?.headers, 'x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  const realIp = headerValue(req?.headers, 'x-real-ip');
  if (realIp) return realIp;
  return req?.ip || req?.socket?.remoteAddress || 'unknown';
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= 10) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}
