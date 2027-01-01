import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ query }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { workPostRemove, workPostStatus } from './workMatching.js';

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

describe('work matching workspace authorization', () => {
  it('cannot change a post owned by another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await workPostStatus(owner, { id: 'foreign-post', status: 'shortlisted' });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where id = $2 and workspace_id = $3'),
      ['shortlisted', 'foreign-post', 'workspace-a'],
    );
  });

  it('cannot delete a post owned by another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await workPostRemove(owner, { id: 'foreign-post' });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where id = $1 and workspace_id = $2'),
      ['foreign-post', 'workspace-a'],
    );
  });

  it('rejects mutations when the workspace guard is read-only', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });

    const result = await workPostStatus(owner, { id: 'post-a', status: 'shortlisted' });

    expect(result.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });
});
