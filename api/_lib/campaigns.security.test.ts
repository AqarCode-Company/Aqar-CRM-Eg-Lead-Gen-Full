import { afterEach, describe, expect, it, vi } from 'vitest';

const clientQuery = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
const connect = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ connect }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { approveCampaign } from './campaigns.js';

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

describe('campaign workspace authorization', () => {
  it('does not approve a campaign belonging to another workspace', async () => {
    clientQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    connect.mockResolvedValue({ query: clientQuery, release });

    const result = await approveCampaign(owner, { id: 'foreign-campaign' });

    expect(result.status).toBe(404);
    expect(clientQuery).toHaveBeenNthCalledWith(2,
      'select status from crm.campaigns where id = $1 and workspace_id = $2 for update',
      ['foreign-campaign', 'workspace-a'],
    );
    expect(clientQuery).toHaveBeenCalledTimes(3);
    expect(clientQuery).toHaveBeenLastCalledWith('rollback');
    expect(release).toHaveBeenCalledOnce();
  });

  it('does not start a transaction for a read-only workspace', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });

    const result = await approveCampaign(owner, { id: 'campaign-a' });

    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
