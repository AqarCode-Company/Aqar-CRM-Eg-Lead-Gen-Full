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

  it('says in the log which action the API refused, and why', async () => {
    // A failed browser journey is read from the job log, so a refusal has to leave a line there: the
    // action, the status, the code and the message are what tell "the API refused" from "the screen
    // never asked".
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 502,
      text: async () => '{"error":"the bucket refused the object","code":"upload_failed"}',
    })));
    await expect(callApi('attachment-upload', { entity: 'delivery_project', entityId: 'p-1', fileName: 'a.txt', contentBase64: 'YQ==' }))
      .rejects.toMatchObject({ code: 'upload_failed' });
    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0]?.[0]);
    expect(line).toContain('attachment-upload');
    expect(line).toContain('502');
    expect(line).toContain('upload_failed');
    expect(line).toContain('the bucket refused the object');
    logged.mockRestore();
  });

  it('logs nothing when the request succeeded', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchMock);
    await callApi('query', { collection: 'companies' });
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('rejects an unknown action at compile time', () => {
    const attempt = () => {
      // @ts-expect-error 'totally-fake-action' is not a DbAction from @aqar/contracts
      return callApi('totally-fake-action', {});
    };
    expect(typeof attempt).toBe('function');
  });
});
