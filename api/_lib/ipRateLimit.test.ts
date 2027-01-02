import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ query }) }));

import { clientIpForRateLimit, consumeIpRateLimit, enforceIpRateLimit, ingressPolicyForPath } from './ipRateLimit.js';

afterEach(() => {
  query.mockReset();
  vi.unstubAllEnvs();
});

describe('shared IP ingress rate limits', () => {
  it('maps every Express ingress route to the shared Vercel policy vocabulary', () => {
    expect(ingressPolicyForPath('/db/companies').action).toBe('api-db');
    expect(ingressPolicyForPath('/email/send').action).toBe('api-email-send');
    expect(ingressPolicyForPath('/sheets/fetch').action).toBe('api-sheets-fetch');
    expect(ingressPolicyForPath('/channels/feed').action).toBe('api-channel-feed');
    expect(ingressPolicyForPath('/webhooks/meta').action).toBe('api-webhook-meta');
    expect(ingressPolicyForPath('/webhooks/telegram').action).toBe('api-webhook-meta');
    expect(ingressPolicyForPath('/webhooks/resend').action).toBe('api-webhook-resend');
    expect(ingressPolicyForPath('/social/oauth').action).toBe('api-social-oauth');
    expect(ingressPolicyForPath('/social/data-deletion').action).toBe('api-social-data-deletion');
    expect(ingressPolicyForPath('/cron/social').action).toBe('api-cron-social');
    expect(ingressPolicyForPath('/health').action).toBe('api-health');
    expect(ingressPolicyForPath('/v1/openapi.json').action).toBe('api-v1-openapi');
    expect(ingressPolicyForPath('/unknown').action).toBe('api-global');
  });

  it('prefers platform-authenticated client IP headers and normalizes mapped IPv4', () => {
    expect(clientIpForRateLimit({
      headers: { 'x-vercel-forwarded-for': '203.0.113.8, 10.0.0.2' },
      socket: { remoteAddress: '127.0.0.1' },
    } as never)).toBe('203.0.113.8');

    expect(clientIpForRateLimit({
      headers: { 'cf-connecting-ip': '198.51.100.4' },
      socket: { remoteAddress: '127.0.0.1' },
    } as never)).toBe('198.51.100.4');

    expect(clientIpForRateLimit({
      headers: {},
      socket: { remoteAddress: '::ffff:192.0.2.9' },
    } as never)).toBe('192.0.2.9');
  });

  it('exempts only the disposable browser-journey stack from the shared IP budget', async () => {
    vi.stubEnv('FIREBASE_PROJECT_ID', 'demo-aqarcode');
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099');
    vi.stubEnv('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/aqar_e2e?sslmode=disable');

    await expect(consumeIpRateLimit({
      headers: {},
      socket: { remoteAddress: '127.0.0.1' },
    } as never, 'api-db', 300, 60)).resolves.toBe(true);
    expect(query).not.toHaveBeenCalled();
  });

  it('does not exempt an external database even with the emulator project id', async () => {
    vi.stubEnv('FIREBASE_PROJECT_ID', 'demo-aqarcode');
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099');
    vi.stubEnv('DATABASE_URL', 'postgresql://postgres:secret@db.example.test:5432/aqar_e2e');
    query.mockResolvedValue({ rows: [{ request_count: 1 }], rowCount: 1 });

    await expect(consumeIpRateLimit({
      headers: {},
      socket: { remoteAddress: '127.0.0.1' },
    } as never, 'api-db', 300, 60)).resolves.toBe(true);
    expect(query).toHaveBeenCalledOnce();
  });

  it('stores only an HMAC of the client IP and uses an atomic database bucket', async () => {
    vi.stubEnv('API_RATE_LIMIT_SECRET', 'test-rate-limit-secret');
    query.mockResolvedValue({ rows: [{ request_count: 2 }], rowCount: 1 });
    const req = {
      headers: { 'x-vercel-forwarded-for': '203.0.113.10' },
      socket: { remoteAddress: '127.0.0.1' },
    } as never;

    const allowed = await consumeIpRateLimit(req, 'api-db', 2, 60);

    expect(allowed).toBe(true);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain('on conflict (action, ip_hash, window_start)');
    expect(query.mock.calls[0][0]).toContain('where expires_at < now()');
    const expectedHash = createHmac('sha256', 'test-rate-limit-secret').update('203.0.113.10').digest('hex');
    expect(query.mock.calls[0][1]).toEqual(['api-db', expectedHash, 60]);
    expect(query.mock.calls[0][1]).not.toContain('203.0.113.10');
  });

  it('rejects requests over the configured threshold', async () => {
    query.mockResolvedValue({ rows: [{ request_count: 11 }], rowCount: 1 });
    const allowed = await consumeIpRateLimit({
      headers: {},
      socket: { remoteAddress: '192.0.2.15' },
    } as never, 'api-social-oauth', 10, 60);

    expect(allowed).toBe(false);
  });

  it('returns a sanitized 429 response with Retry-After', async () => {
    query.mockResolvedValue({ rows: [{ request_count: 31 }], rowCount: 1 });
    const headers: Record<string, string> = {};
    const response = {
      statusCode: 200,
      setHeader: (name: string, value: string) => { headers[name] = value; },
      end: vi.fn(),
    };

    const allowed = await enforceIpRateLimit({
      headers: {},
      socket: { remoteAddress: '192.0.2.16' },
    } as never, response as never, 'api-email-send', 30, 60);

    expect(allowed).toBe(false);
    expect(response.statusCode).toBe(429);
    expect(headers['Retry-After']).toBe('60');
    expect(headers['Cache-Control']).toBe('no-store');
    expect(response.end).toHaveBeenCalledWith(JSON.stringify({ error: 'Too many requests. Try again later.' }));
  });
});
