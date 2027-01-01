import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';

const writable = vi.hoisted(() => vi.fn());
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));

import { handleWorkflowAction } from './workflows.js';

afterEach(() => {
  writable.mockReset();
  writable.mockResolvedValue(null);
});

describe('workflow workspace authorization', () => {
  it('does not return a workflow instance owned by another workspace', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const pool = { query } as unknown as Pool;

    const result = await handleWorkflowAction(pool, 'workspace-a', 'workflow-instance-get', {
      instanceId: 'foreign-instance',
    });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where i.workspace_id = $1 and i.id = $2'),
      ['workspace-a', 'foreign-instance'],
    );
    expect(query).toHaveBeenCalledOnce();
  });

  it('cannot start a workflow from a template version owned by another workspace', async () => {
    const clientQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // begin
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // advisory lock
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // same-workspace idempotency lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // published template version lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // rollback
    const release = vi.fn();
    const pool = {
      connect: vi.fn().mockResolvedValue({ query: clientQuery, release }),
    } as unknown as Pool;

    const result = await handleWorkflowAction(pool, 'workspace-a', 'workflow-start', {
      templateVersionId: 'foreign-template-version',
      title: 'Foreign workflow',
      idempotencyKey: 'foreign-template-attempt',
    });

    expect(result.status).toBe(404);
    expect(clientQuery.mock.calls[3][0]).toContain('where workspace_id = $1 and id = $2 and status = \'published\'');
    expect(clientQuery.mock.calls[3][1]).toEqual(['workspace-a', 'foreign-template-version']);
    expect(release).toHaveBeenCalledOnce();
  });

  it('refuses write actions in a read-only workspace before opening a transaction', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });
    const connect = vi.fn();
    const pool = { connect } as unknown as Pool;

    const result = await handleWorkflowAction(pool, 'workspace-a', 'workflow-start', {
      templateVersionId: 'template-a',
      title: 'Workflow',
      idempotencyKey: 'key-a',
    });

    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
