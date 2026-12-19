/**
 * Bound Firebase ID-token verification caching to both the local cache TTL and
 * the signed token's own expiry. This helper only reads exp; identity is still
 * accepted exclusively from a successful Identity Toolkit accounts:lookup.
 */
export const FIREBASE_TOKEN_CACHE_TTL_MS = 5 * 60 * 1000;
export const FIREBASE_TOKEN_EXPIRY_SKEW_MS = 30 * 1000;

export function firebaseTokenCacheExpiry(idToken: string, now = Date.now()): number | null {
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
    const tokenExpiresAt = payload.exp * 1000;
    const cacheExpiresAt = Math.min(
      now + FIREBASE_TOKEN_CACHE_TTL_MS,
      tokenExpiresAt - FIREBASE_TOKEN_EXPIRY_SKEW_MS,
    );
    return cacheExpiresAt > now ? cacheExpiresAt : null;
  } catch {
    return null;
  }
}
