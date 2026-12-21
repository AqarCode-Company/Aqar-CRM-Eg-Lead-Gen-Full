import { afterEach, describe, expect, it, vi } from 'vitest';
import { callApi, configureApiClient } from './index';

const fetchMock = vi.fn(async () => ({
  ok: true,
  status: 200,
  text: async () => '{"docs":[]}',
}));

configureApiClient({
  getToken: async () => 'test-token',
  markRejection: (error) => error,
  baseUrl: 'https://api.test/db',
});

describe('callApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  it('posts to the action path with the bearer token', async () => {
    vi.stubGlobal('fetch', fetchMock);
    await callApi('query', { collection: 'companies' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/db/query');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-token' });
  });

  it('rejects an unknown action at compile time', () => {
    const attempt = () => {
      // @ts-expect-error 'totally-fake-action' is not a DbAction from @aqar/contracts
      return callApi('totally-fake-action', {});
    };
    expect(typeof attempt).toBe('function');
  });
});
