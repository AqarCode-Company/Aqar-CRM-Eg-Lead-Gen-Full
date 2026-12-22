import { afterEach, describe, expect, it, vi } from 'vitest';
import { callApi, commitOps, configureApiClient, type WireOp } from './index';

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


function createWriteOps(count: number): WireOp[] {
  return Array.from({ length: count }, (_, index) => ({
    op: 'set',
    collection: 'companies',
    id: `company-${index}`,
    data: { name: `Company ${index}` },
  }));
}

describe('commitOps', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  it('sends a supported 500-operation batch in one atomic request', async () => {
    vi.stubGlobal('fetch', fetchMock);

    await commitOps(createWriteOps(500));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).ops).toHaveLength(500);
  });

  it('rejects an oversized batch before making any request', async () => {
    vi.stubGlobal('fetch', fetchMock);

    await expect(commitOps(createWriteOps(501))).rejects.toThrow(/500 operations/);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
