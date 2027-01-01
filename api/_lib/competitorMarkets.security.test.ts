import { afterEach, describe, expect, it, vi } from 'vitest';

const clientQuery = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
const connect = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ connect }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { competitorMarketsSet } from './competitorMarkets.js';

const owner = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
} as const;

afterEach(() => {
  clientQuery.mockReset();
  release.mockReset();
  connect.mockReset();
  writable.mockReset();
  writable.mockResolvedValue(null);
});

describe('competitor market workspace authorization', () => {
  it('does not attach markets to a competitor owned by another workspace', async () => {
    clientQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // begin
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // workspace-qualified competitor lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // rollback
    connect.mockResolvedValue({ query: clientQuery, release });

    const result = await competitorMarketsSet(owner, {
      competitorId: 'foreign-competitor',
      sectorIds: ['sector-a'],
    });

    expect(result.status).toBe(404);
    expect(clientQuery.mock.calls[1][0]).toContain('where workspace_id = $1 and id = $2');
    expect(clientQuery.mock.calls[1][1]).toEqual(['workspace-a', 'foreign-competitor']);
    expect(clientQuery).toHaveBeenCalledTimes(3);
    expect(clientQuery).toHaveBeenLastCalledWith('rollback');
    expect(release).toHaveBeenCalledOnce();
  });

  it('refuses to mutate competitor markets in a read-only workspace', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });
    const result = await competitorMarketsSet(owner, { competitorId: 'competitor-a', sectorIds: [] });
    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
