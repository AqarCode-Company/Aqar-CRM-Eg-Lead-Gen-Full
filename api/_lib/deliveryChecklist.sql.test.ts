import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The checklist statement, without a database.
 *
 * Two things this pins that a mocked service cannot: the workspace comes from the authenticated
 * identity and never from the body, and the row and its audit entry are one statement, because a
 * checklist that says a handover was met is only worth anything if the record of who said so
 * cannot go missing.
 */
const recorded: Array<{ sql: string; params: unknown[] }> = [];
let projectFound = true;

const client = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*(begin|commit|rollback)\s*$/i.test(sql)) return { rows: [], rowCount: 0 };
    if (/for update/.test(sql)) return { rows: projectFound ? [{ '?column?': 1 }] : [], rowCount: projectFound ? 1 : 0 };
    if (/coalesce\(max\(position\)/.test(sql)) return { rows: [{ position: 0 }], rowCount: 1 };
    if (/with added as/.test(sql)) {
      return {
        rows: [{ id: 'item-1', label: 'Signed handover', state: 'pending', note: '', position: 0 }],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  },
  release: () => undefined,
};

const pool = {
  connect: async () => client,
  query: async () => ({ rows: [], rowCount: 0 }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: async () => null }));

const { deliveryChecklistSave } = await import('./delivery.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

beforeEach(() => {
  recorded.length = 0;
  projectFound = true;
});

describe('delivery-checklist-save', () => {
  it('writes the criterion and its audit row in one statement, scoped to the identity', async () => {
    const result = await deliveryChecklistSave(user as never, {
      projectId: 'project-1',
      label: 'Signed handover',
      workspaceId: 'someone-else',
    });

    expect(result.status).toBe(200);
    const statement = recorded.find((entry) => /with added as/.test(entry.sql));
    expect(statement).toBeDefined();
    expect(statement?.sql).toContain('insert into crm.delivery_checklist_items');
    expect(statement?.sql).toContain('insert into crm.audit_logs');
    expect(statement?.params[1]).toBe('workspace-1');
    expect(statement?.params).not.toContain('someone-else');
  });

  it('refuses a project that is not in this workspace before writing anything', async () => {
    projectFound = false;
    const result = await deliveryChecklistSave(user as never, { projectId: 'gone', label: 'Anything' });
    expect(result.status).toBe(404);
    expect(recorded.some((entry) => /insert into crm.delivery_checklist_items/.test(entry.sql))).toBe(false);
  });

  it('refuses a criterion with no label and no id', async () => {
    const result = await deliveryChecklistSave(user as never, { projectId: 'project-1' });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('label_required');
  });
});
