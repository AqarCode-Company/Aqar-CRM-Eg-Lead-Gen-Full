import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const ipLimit = vi.hoisted(() => vi.fn());
vi.mock('../_lib/ipRateLimit.js', () => ({ enforceIpRateLimit: ipLimit }));
vi.mock('../_lib/db.js', () => ({
  getDbPool: () => ({ query }),
}));

import handler from './data-deletion.js';

function signedRequest(secret: string): string {
  const payload = Buffer.from(JSON.stringify({ user_id: 'meta-user-1' }), 'utf8')
    .toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${signature}.${payload}`;
}

function response() {
  const state: { statusCode: number; body: string; headers: Record<string, string> } = {
    statusCode: 200,
    body: '',
    headers: {},
  };
  const res: { statusCode: number; setHeader(name: string, value: string): void; end(value?: string): void } = {
    statusCode: 200,
    setHeader(name: string, value: string) { state.headers[name] = value; },
    end(value?: string) { state.body = value ?? ''; },
  };
  Object.defineProperty(res, 'statusCode', {
    get: () => state.statusCode,
    set: (value: number) => { state.statusCode = value; },
  });
  return { state, res: res as unknown as ServerResponse };
}

beforeEach(() => ipLimit.mockResolvedValue(true));

afterEach(() => {
  vi.unstubAllEnvs();
  query.mockReset();
  ipLimit.mockReset();
  vi.restoreAllMocks();
});

describe('Meta data-deletion callback error contract', () => {
  it('rejects oversized pre-parsed callback bodies before database access', async () => {
    vi.stubEnv('META_APP_SECRET', 'test-meta-secret');
    const { state, res } = response();
    const req = {
      method: 'POST',
      body: { signed_request: 'x'.repeat(2 * 1024 * 1024 + 1) },
    } as unknown as IncomingMessage & { body?: unknown };

    await handler(req, res);

    expect(state.statusCode).toBe(413);
    expect(state.body).toContain('too large');
    expect(query).not.toHaveBeenCalled();
  });

  it('does not expose database exception details when persistence fails', async () => {
    vi.stubEnv('META_APP_SECRET', 'test-meta-secret');
    vi.stubEnv('APP_URL', 'https://example.test');
    query.mockRejectedValue(new Error('private database host and password'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { state, res } = response();
    const req = {
      method: 'POST',
      body: JSON.stringify({ signed_request: signedRequest('test-meta-secret') }),
    } as unknown as IncomingMessage & { body?: unknown };

    await handler(req, res);

    expect(state.statusCode).toBe(503);
    expect(state.body).toContain('The request could not be recorded.');
    expect(state.body).not.toContain('private database host');
    expect(log).toHaveBeenCalledOnce();
  });
});
