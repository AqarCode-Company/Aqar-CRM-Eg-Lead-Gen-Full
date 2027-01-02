import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { httpsRequest, agentDestroy, HttpsAgent } = vi.hoisted(() => {
  const httpsRequest = vi.fn();
  const agentDestroy = vi.fn();
  class MockHttpsAgent {
    constructor(_options: unknown) {}
    destroy() {
      agentDestroy();
    }
  }
  return { httpsRequest, agentDestroy, HttpsAgent: MockHttpsAgent };
});
let capturedOptions: { url: URL; options: { servername: string; lookup: (host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => void } } | null = null;
vi.mock('node:https', () => ({ request: httpsRequest, Agent: HttpsAgent }));

import { fetchPinnedPublicHttps, resolvePublicHost } from './safeFetch.js';

afterEach(() => {
  httpsRequest.mockReset();
  agentDestroy.mockReset();
  capturedOptions = null;
});

describe('DNS-pinned public fetch', () => {
  it('rejects private, documentation, mixed and literal-IP destinations', async () => {
    const resolver = vi.fn()
      .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }])
      .mockResolvedValueOnce([{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.4', family: 4 }])
      .mockResolvedValueOnce([{ address: '192.0.2.10', family: 4 }])
      .mockResolvedValueOnce([{ address: '2001:db8::1', family: 6 }]);

    expect(await resolvePublicHost('loopback.example', resolver as never)).toMatchObject({ ok: false });
    expect(await resolvePublicHost('mixed.example', resolver as never)).toMatchObject({ ok: false });
    expect(await resolvePublicHost('docs.example', resolver as never)).toMatchObject({ ok: false });
    expect(await resolvePublicHost('ipv6-docs.example', resolver as never)).toMatchObject({ ok: false });
    expect(await resolvePublicHost('127.0.0.1', resolver)).toMatchObject({ ok: false });
    expect(await resolvePublicHost('localhost')).toMatchObject({ ok: false });
  });

  it('pins TLS requests to the exact address returned by the public DNS check', async () => {
    httpsRequest.mockImplementation((url, options, onResponse) => {
      const response = new EventEmitter() as EventEmitter & {
        statusCode: number;
        statusMessage: string;
        headers: Record<string, string>;
      };
      response.statusCode = 200;
      response.statusMessage = 'OK';
      response.headers = { 'content-type': 'application/json' };
      onResponse(response);

      const request = new EventEmitter() as EventEmitter & {
        setTimeout: ReturnType<typeof vi.fn>;
        end: ReturnType<typeof vi.fn>;
        destroy: ReturnType<typeof vi.fn>;
      };
      request.setTimeout = vi.fn();
      request.destroy = vi.fn();
      request.end = vi.fn(() => {
        response.emit('data', Buffer.from('{"ok":true}'));
        response.emit('end');
      });
      capturedOptions = { url, options };
      return request;
    });

    const response = await fetchPinnedPublicHttps('https://provider.example/v1/models', {
      method: 'GET',
    }, {
      resolution: { ok: true, addresses: [{ address: '8.8.8.8', family: 4 }] },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(capturedOptions?.url.hostname).toBe('provider.example');
    expect(capturedOptions?.options.servername).toBe('provider.example');

    const lookup = capturedOptions!.options.lookup;
    const resolved = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      lookup('provider.example', {}, (error: unknown, address: unknown, family: unknown) => {
        if (error) reject(error);
        else resolve({ address: String(address), family: Number(family) });
      });
    });
    expect(resolved).toEqual({ address: '8.8.8.8', family: 4 });
    expect(agentDestroy).toHaveBeenCalledOnce();
  });
});
