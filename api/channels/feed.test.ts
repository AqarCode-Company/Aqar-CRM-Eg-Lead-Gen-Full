import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const consume = vi.hoisted(() => vi.fn());
const ipLimit = vi.hoisted(() => vi.fn());
vi.mock('../_lib/ipRateLimit.js', () => ({ enforceIpRateLimit: ipLimit }));
vi.mock('../_lib/db.js', () => ({
  getDbPool: () => ({ query }),
  consumeApiRateLimit: consume,
}));

import handler from './feed.js';
import { hashOutToken } from '../_lib/channelFeeds.js';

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

function request(): IncomingMessage {
  return {
    url: '/api/channels/feed?token=feed-token-123456789',
    method: 'GET',
    headers: {},
  } as unknown as IncomingMessage;
}

afterEach(() => {
  query.mockReset();
  consume.mockReset();
  ipLimit.mockReset();
});

describe('public channel calendar feed rate limit', () => {
  it('rejects a valid feed token after the shared workspace limit is exhausted', async () => {
    ipLimit.mockResolvedValue(true);
    query.mockResolvedValueOnce({
      rows: [{ id: 'feed-1', workspace_id: 'workspace-a', listing_name: 'Hotel A' }],
    });
    consume.mockResolvedValue(false);
    const { state, res } = response();

    await handler(request(), res);

    expect(consume).toHaveBeenCalledWith('workspace-a', 'channel-feed-read', 120, 600);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain('out_token_hash = $1');
    expect(query.mock.calls[0][1]).toEqual([hashOutToken('feed-token-123456789')]);
    expect(state.statusCode).toBe(429);
    expect(state.body).toContain('rate limit');
  });

  it('reads nights only after the shared limit accepts the workspace', async () => {
    ipLimit.mockResolvedValue(true);
    query
      .mockResolvedValueOnce({
        rows: [{ id: 'feed-1', workspace_id: 'workspace-a', listing_name: 'Hotel A' }],
      })
      .mockResolvedValueOnce({ rows: [{ night: '2027-01-01' }] });
    consume.mockResolvedValue(true);
    const { state, res } = response();

    await handler(request(), res);

    expect(consume).toHaveBeenCalledWith('workspace-a', 'channel-feed-read', 120, 600);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][1]).toEqual(['workspace-a']);
    expect(state.statusCode).toBe(200);
    expect(state.headers['Content-Type']).toBe('text/calendar; charset=utf-8');
  });
});
