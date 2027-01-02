import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ query }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { channelFeedAdd, channelFeedRotate, channelFeedsOverview, hashOutToken } from './channelFeeds.js';

const owner = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
} as const;

afterEach(() => {
  query.mockReset();
  writable.mockReset();
  writable.mockResolvedValue(null);
});

describe('outbound channel feed token storage', () => {
  it('stores only a SHA-256 digest when creating an outbound feed', async () => {
    query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const result = await channelFeedAdd(owner, {
      channel: 'booking',
      listingName: 'Hotel A',
      direction: 'out',
    });

    expect(result.status).toBe(200);
    const outPath = (result.body as { outPath: string }).outPath;
    const token = new URL(outPath, 'https://crm.example.test').searchParams.get('token');
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    expect(query.mock.calls[1][0]).toContain('out_token_hash');
    expect(query.mock.calls[1][1][7]).toBe(hashOutToken(token!));
    expect(query.mock.calls[1][1]).not.toContain(token);
    expect(query.mock.calls[1][0]).toContain('out_token, out_token_hash');
  });

  it('rotates the digest and returns the raw bearer only once', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 1 });

    const result = await channelFeedRotate(owner, { id: 'feed-a' });

    expect(result.status).toBe(200);
    const outPath = (result.body as { outPath: string }).outPath;
    const token = new URL(outPath, 'https://crm.example.test').searchParams.get('token');
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('out_token = null, out_token_hash = $1'),
      [hashOutToken(token!), 'feed-a', 'workspace-a'],
    );
    expect(query.mock.calls[0][1]).not.toContain(token);
  });

  it('lists only whether an outbound token exists, never the token or its digest', async () => {
    query
      .mockResolvedValueOnce({
        rows: [{
          id: 'feed-a',
          channel: 'booking',
          listing_name: 'Hotel A',
          direction: 'out',
          ics_url: null,
          out_token_hash: 'stored-digest',
          last_synced_at: null,
          last_attempt_at: null,
          failure_count: 0,
          next_attempt_at: null,
          last_status: 'new',
          last_error: null,
          company_id: null,
          company_name: null,
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const result = await channelFeedsOverview(owner);
    const feed = (result.body as { feeds: Array<Record<string, unknown>> }).feeds[0];

    expect(feed.hasOutToken).toBe(true);
    expect(feed.outPath).toBeNull();
    expect(feed).not.toHaveProperty('out_token_hash');
    expect(feed).not.toHaveProperty('out_token');
  });
});
