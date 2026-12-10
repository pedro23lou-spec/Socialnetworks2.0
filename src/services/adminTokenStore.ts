// Zero-dependency in-memory store for the server-issued admin Bearer token.
// Kept strictly in JS memory (never written to localStorage/sessionStorage)
// and isolated here to avoid circular imports between service modules.
let inMemoryAdminBearerToken: string | null = null;

export function setInMemoryServerToken(token: string | null): void {
  inMemoryAdminBearerToken =
    typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
}

export function getInMemoryServerToken(): string | null {
  return inMemoryAdminBearerToken;
}

export function hasInMemoryServerToken(): boolean {
  return Boolean(inMemoryAdminBearerToken);
}

export function getAdminAuthHeaders(): Record<string, string> {
  return inMemoryAdminBearerToken
    ? { Authorization: `Bearer ${inMemoryAdminBearerToken}` }
    : {};
}

export function clearInMemoryServerToken(): void {
  inMemoryAdminBearerToken = null;
}
