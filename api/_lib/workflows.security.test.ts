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

  it('keeps workflow template and instance list reads inside the caller workspace', async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    const pool = { query } as unknown as Pool;

    const templates = await handleWorkflowAction(pool, 'workspace-a', 'workflow-template-list', {});
    const instances = await handleWorkflowAction(pool, 'workspace-a', 'workflow-instance-page', { status: 'open' });

    expect(templates.status).toBe(200);
    expect(instances.status).toBe(200);
    expect(query.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(query.mock.calls.every((call) => call[1]?.[0] === 'workspace-a')).toBe(true);
    expect(query.mock.calls.some((call) => String(call[0]).includes('where t.workspace_id = $1'))).toBe(true);
    expect(query.mock.calls.some((call) => String(call[0]).includes('where i.workspace_id = $1'))).toBe(true);
  });

  it('seeds the validation template only inside the current workspace', async () => {
    const query = vi.fn(async () => ({
      rows: [{ id: 'template-a', version_id: 'version-a', version_no: 1, status: 'published' }],
      rowCount: 1,
    }));
    const pool = { query } as unknown as Pool;

    const result = await handleWorkflowAction(pool, 'workspace-a', 'workflow-validation-template', {});

    expect(result.status).toBe(200);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where t.workspace_id = $1 and t.template_key'),
      ['workspace-a'],
    );
  });

  it('creates every workflow template child with the authenticated workspace ID', async () => {
    const clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    const release = vi.fn();
    const connect = vi.fn().mockResolvedValue({ query: clientQuery, release });

    const result = await handleWorkflowAction(
      { connect } as unknown as Pool,
      'workspace-a',
      'workflow-template-create',
      {
        templateKey: 'security-test',
        name: 'Security test workflow',
        stages: [
          { key: 'start', name: 'Start', position: 1, terminal: false },
          { key: 'finish', name: 'Finish', position: 2, terminal: true },
        ],
        transitions: [{ key: 'finish', from: 'start', to: 'finish' }],
      },
    );

    expect(result.status).toBe(201);
    const inserts = clientQuery.mock.calls.filter(([sql]) => String(sql).startsWith('insert into crm.workflow_'));
    expect(inserts.length).toBeGreaterThanOrEqual(3);
    expect(inserts.every((call) => call[1]?.[1] === 'workspace-a')).toBe(true);
  });

  it.each([
    ['workflow-template-revise', { templateId: 'foreign-template' }, 'workflow_templates'],
    ['workflow-template-publish', { versionId: 'foreign-version' }, 'workflow_template_versions'],
    ['workflow-transition', { instanceId: 'foreign-instance', transitionKey: 'advance', expectedVersion: 1, idempotencyKey: 'workflow-key-a' }, 'workflow_instances'],
    ['workflow-complete', { instanceId: 'foreign-instance', expectedVersion: 1, idempotencyKey: 'workflow-key-b' }, 'workflow_instances'],
    ['workflow-approval-request', { instanceId: 'foreign-instance', idempotencyKey: 'workflow-key-c' }, 'workflow_instances'],
    ['workflow-approval-decide', { instanceId: 'foreign-instance', approvalId: 'foreign-approval', decision: 'approved', idempotencyKey: 'workflow-key-d' }, 'workflow_instances'],
    ['workflow-control', { instanceId: 'foreign-instance', operation: 'pause', expectedVersion: 1, idempotencyKey: 'workflow-key-e' }, 'workflow_instances'],
    ['workflow-assignment-set', { instanceId: 'foreign-instance', assigneeUid: 'workspace-a', expectedVersion: 1, idempotencyKey: 'workflow-key-f' }, 'workflow_instances'],
    ['workflow-reopen', { instanceId: 'foreign-instance', targetStageKey: 'start', expectedVersion: 1, idempotencyKey: 'workflow-key-g' }, 'workflow_instances'],
  ])('%s cannot mutate a foreign template or instance', async (action, payload, table) => {
    const clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const release = vi.fn();
    const connect = vi.fn().mockResolvedValue({ query: clientQuery, release });

    const result = await handleWorkflowAction(
      { connect } as unknown as Pool,
      'workspace-a',
      action,
      payload,
    );

    expect(result.status).toBe(404);
    const scoped = clientQuery.mock.calls.find(([sql]) =>
      String(sql).includes(`from crm.${table}`) && String(sql).includes('workspace_id = $1'),
    );
    expect(scoped).toBeDefined();
    expect(scoped?.[1]?.[0]).toBe('workspace-a');
    expect(scoped?.[1]?.[1]).toMatch(/^foreign-/);
  });

  it('refuses write actions in a read-only workspace before opening a transaction', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });
    const connect = vi.fn();
    const pool = { connect } as unknown as Pool;

    const result = await handleWorkflowAction(pool, 'workspace-a', 'workflow-start', {
      templateVersionId: 'template-a',
      title: 'Workflow',
      idempotencyKey: 'workflow-key-a',
    });

    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
