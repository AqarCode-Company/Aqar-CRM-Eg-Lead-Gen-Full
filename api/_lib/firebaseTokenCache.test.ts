import { describe, expect, it } from 'vitest';
import {
  FIREBASE_TOKEN_CACHE_TTL_MS,
  FIREBASE_TOKEN_EXPIRY_SKEW_MS,
  firebaseTokenCacheExpiry,
} from './firebaseTokenCache.js';

function tokenWithExpiry(exp: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ exp, sub: 'untrusted-test-subject' })).toString('base64url');
  return `${header}.${payload}.signature`;
}

describe('firebaseTokenCacheExpiry', () => {
  const now = 1_800_000_000_000;

  it('caps a long-lived token at the short local cache TTL', () => {
    const expiry = firebaseTokenCacheExpiry(tokenWithExpiry((now + 60 * 60_000) / 1000), now);
    expect(expiry).toBe(now + FIREBASE_TOKEN_CACHE_TTL_MS);
  });

  it('expires the cache before the signed token expiry', () => {
    const tokenExpiry = now + 2 * 60_000;
    const expiry = firebaseTokenCacheExpiry(tokenWithExpiry(tokenExpiry / 1000), now);
    expect(expiry).toBe(tokenExpiry - FIREBASE_TOKEN_EXPIRY_SKEW_MS);
  });

  it('does not cache a token that is already within the expiry safety window', () => {
    const tokenExpiry = now + 10_000;
    expect(firebaseTokenCacheExpiry(tokenWithExpiry(tokenExpiry / 1000), now)).toBeNull();
  });

  it('does not cache malformed tokens or tokens without a numeric exp', () => {
    expect(firebaseTokenCacheExpiry('not-a-jwt', now)).toBeNull();
    const header = Buffer.from('{}').toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'no-exp' })).toString('base64url');
    expect(firebaseTokenCacheExpiry(`${header}.${payload}.sig`, now)).toBeNull();
  });
});
