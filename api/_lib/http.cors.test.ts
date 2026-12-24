import type { IncomingMessage, ServerResponse } from 'http';
import { describe, expect, it } from 'vitest';
import { applyCors } from './http.js';

/**
 * The preflight is the whole difference between a separately deployed front-end working and every
 * call failing before it is sent, so it is worth a test rather than a manual check on the day.
 */
function request(method: string, origin?: string) {
  return { method, headers: origin ? { origin } : {} } as unknown as IncomingMessage;
}

function response() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    ended: false,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    end() {
      res.ended = true;
    },
  };
  return { res: res as unknown as ServerResponse & { ended: boolean }, headers, state: res };
}

const env = { CORS_ALLOWED_ORIGINS: 'https://crm-sales-preview.vercel.app, https://app.example.com' };

describe('applyCors', () => {
  it('answers a preflight from a listed origin with 204 and the allow headers', () => {
    const { res, headers, state } = response();
    const handled = applyCors(request('OPTIONS', 'https://crm-sales-preview.vercel.app'), res, env);

    expect(handled).toBe(true);
    expect(state.statusCode).toBe(204);
    expect(state.ended).toBe(true);
    expect(headers['access-control-allow-origin']).toBe('https://crm-sales-preview.vercel.app');
    expect(headers['access-control-allow-methods']).toContain('POST');
    expect(headers['access-control-allow-headers']).toBe('Authorization, Content-Type');
  });

  it('lets a listed origin through on the real request without ending it', () => {
    const { res, headers, state } = response();
    const handled = applyCors(request('POST', 'https://app.example.com'), res, env);

    expect(handled).toBe(false);
    expect(state.ended).toBe(false);
    expect(headers['access-control-allow-origin']).toBe('https://app.example.com');
  });

  it('gives an unlisted origin no allow header at all', () => {
    const { res, headers } = response();
    applyCors(request('POST', 'https://evil.example.net'), res, env);

    expect(headers['access-control-allow-origin']).toBeUndefined();
    expect(headers.vary).toBe('Origin');
  });

  it('answers a preflight from an unlisted origin without allowing it', () => {
    const { res, headers, state } = response();
    const handled = applyCors(request('OPTIONS', 'https://evil.example.net'), res, env);

    expect(handled).toBe(true);
    expect(state.statusCode).toBe(204);
    expect(headers['access-control-allow-origin']).toBeUndefined();
  });

  it('behaves for a request with no Origin, which is how the server-to-server calls arrive', () => {
    const { res, headers } = response();
    const handled = applyCors(request('POST'), res, env);

    expect(handled).toBe(false);
    expect(headers['access-control-allow-origin']).toBeUndefined();
    expect(headers.vary).toBe('Origin');
  });

  it('allows nothing when CORS_ALLOWED_ORIGINS is unset', () => {
    const { res, headers } = response();
    applyCors(request('POST', 'https://app.example.com'), res, {});

    expect(headers['access-control-allow-origin']).toBeUndefined();
  });
});
