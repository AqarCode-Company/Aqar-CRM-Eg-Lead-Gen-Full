import { afterEach, describe, expect, it, vi } from 'vitest';

const clientQuery = vi.hoisted(() => vi.fn());
const query = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
const connect = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ connect, query }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { approveCampaign, deleteIcpProfile, saveIcpProfile } from './campaigns.js';

const owner = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
} as const;

afterEach(() => {
  clientQuery.mockReset();
  query.mockReset();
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

  it('cannot overwrite an ICP profile owned by another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await saveIcpProfile(owner, {
      id: 'foreign-profile',
      name: 'Attempted overwrite',
      profile: { regions: ['Gharbia'] },
    });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where crm.icp_profiles.workspace_id = $2'),
      ['foreign-profile', 'workspace-a', 'Attempted overwrite', JSON.stringify({ regions: ['Gharbia'] })],
    );
  });

  it('cannot delete an ICP profile owned by another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await deleteIcpProfile(owner, { id: 'foreign-profile' });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      'delete from crm.icp_profiles where id = $1 and workspace_id = $2',
      ['foreign-profile', 'workspace-a'],
    );
  });

  it('does not start a transaction for a read-only workspace', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });

    const result = await approveCampaign(owner, { id: 'campaign-a' });

    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
