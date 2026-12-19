import { afterEach, describe, expect, it, vi } from 'vitest';

// The transport reads the signed-in user for its token; the API itself is stubbed per test.
vi.mock('../firebase/config', () => ({
  auth: { currentUser: { getIdToken: async () => 'test-token' } },
}));

import { isDataLayerRejection } from '../lib/dataLayerRejection';
import { callApi } from './pgClient';

async function rejectionFrom(request: () => Promise<unknown>): Promise<unknown> {
  try {
    await request();
  } catch (error) {
    return error;
  }
  throw new Error('the request was expected to fail');
}

describe('the data transport marks its own failures', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('marks a request that never reached the API', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    const error = await rejectionFrom(() => callApi('query', {}));
    expect(error).toBeInstanceOf(Error);
    expect(isDataLayerRejection(error)).toBe(true);
  });

  it('marks a refusal, and keeps the code the screen reads', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ error: 'demo workspace', code: 'DEMO_READ_ONLY' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    )));
    const error = await rejectionFrom(() => callApi('query', {}));
    expect(isDataLayerRejection(error)).toBe(true);
    expect((error as { code?: string }).code).toBe('DEMO_READ_ONLY');
  });

  it('leaves a cancelled request unmarked, so a cancellation cannot blank a route', async () => {
    const cancelled = new Error('The operation was aborted.');
    cancelled.name = 'AbortError';
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw cancelled;
    }));
    const error = await rejectionFrom(() => callApi('query', {}));
    expect(error).toBe(cancelled);
    expect(isDataLayerRejection(error)).toBe(false);
  });
});
