import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The statements the feature and blueprint actions send, without a database.
 *
 * The properties asserted here are the ones the four solution requirement and risk actions got
 * wrong: a mutation that records no audit row, and a write scoped by something other than the
 * verified token's workspace. Neither is visible from a mocked screen and both are visible in the
 * SQL, so a recording pool is enough.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let featureDeliveredByStep = false;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*with locked as/.test(sql)) return { rows: [{ id: 'a', position: 1 }, { id: 'b', position: 0 }], rowCount: 2 };
    if (/^\s*select is_demo from crm\.workspaces/.test(sql)) return { rows: [{ is_demo: false }], rowCount: 1 };
    if (/^\s*select 1 from crm\.solution_briefs/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/^\s*select 1 from crm\.solution_blueprint_steps/.test(sql)) {
      return { rows: featureDeliveredByStep ? [{ '?column?': 1 }] : [], rowCount: featureDeliveredByStep ? 1 : 0 };
    }
    if (/^\s*select 1 from crm\.solution_blueprints[\s\S]*for update/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/^\s*select brief_id from crm\.solution_blueprints/.test(sql)) return { rows: [{ brief_id: 'brief-1' }], rowCount: 1 };
    if (/^\s*select coalesce\(max\(position\)/.test(sql)) return { rows: [{ position: 2 }], rowCount: 1 };
    if (/^\s*select 1 from crm\.solution_features/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/^\s*select status, handoff_project_id from crm\.solution_blueprints/.test(sql)) {
      return { rows: [{ status: 'draft', handoff_project_id: null }], rowCount: 1 };
    }
    if (/^\s*with (written|removed|previous) as/.test(sql)) {
      return {
        rows: [
          {
            id: 'row-1',
            workspace_id: 'workspace-1',
            brief_id: 'brief-1',
            title: 'Arabic RTL invoices',
            description: '',
            priority: 'must',
            status: 'proposed',
            summary: '',
            handoff_project_id: null,
            blueprint_id: 'blueprint-1',
            feature_id: null,
            name: 'Discovery',
            detail: '',
            position: 2,
            estimate_days: null,
            created_at: new Date('2026-12-24T00:00:00.000Z'),
            updated_at: new Date('2026-12-24T00:00:00.000Z'),
          },
        ],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  },
  connect: async () => ({ query: pool.query, release: () => {} }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const {
  solutionBlueprintStepSave,
  solutionFeatureDelete,
  solutionFeatureSave,
} = await import('./solutionBlueprint.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };
const writes = () => recorded.filter((entry) => /^\s*with (written|removed|previous) as/.test(entry.sql));

beforeEach(() => {
  recorded.length = 0;
  featureDeliveredByStep = false;
});

describe('every feature and blueprint mutation records its own audit row', () => {
  it('writes the feature and the audit row in one statement, on create', async () => {
    const result = await solutionFeatureSave(user, { briefId: 'brief-1', title: 'Arabic RTL invoices' });

    expect(result.status).toBe(200);
    expect(writes()).toHaveLength(1);
    const { sql } = writes()[0];
    // The audit insert reads the CTE the write returned: one statement, so one commit or neither.
    expect(sql).toContain('insert into crm.solution_features');
    expect(sql).toContain('insert into crm.audit_logs');
    expect(sql).toContain("'solution_feature_create'");
    expect(sql).toContain('from written w');
  });

  it('writes the update and the audit row in one statement, with the previous row read first', async () => {
    const result = await solutionFeatureSave(user, { id: 'row-1', status: 'accepted' });

    expect(result.status).toBe(200);
    const { sql } = writes()[0];
    expect(sql).toContain('with previous as');
    expect(sql).toContain('update crm.solution_features');
    expect(sql).toContain('insert into crm.audit_logs');
    expect(sql).toContain('previous_values');
    // changed_fields is computed from the two rows rather than trusted from the caller.
    expect(sql).toContain('jsonb_object_keys');
  });

  it('writes the delete and the audit row in one statement', async () => {
    const result = await solutionFeatureDelete(user, { id: 'row-1' });

    expect(result.status).toBe(200);
    const { sql } = writes()[0];
    expect(sql).toContain('delete from crm.solution_features');
    expect(sql).toContain('insert into crm.audit_logs');
    expect(sql).toContain("'solution_feature_delete'");
    // The row that is gone is what the audit keeps.
    expect(sql).toContain('to_jsonb(r)');
  });

  it('refuses to delete a feature a blueprint step delivers, and writes nothing', async () => {
    featureDeliveredByStep = true;
    const result = await solutionFeatureDelete(user, { id: 'row-1' });

    expect(result.status).toBe(409);
    expect((result.body as { code?: string }).code).toBe('feature_in_use');
    expect(writes()).toHaveLength(0);
  });
});

describe('every statement is scoped by the verified workspace, never by the body', () => {
  it('ignores a workspace named in the payload', async () => {
    await solutionFeatureSave(user, { briefId: 'brief-1', title: 'x', workspaceId: 'someone-else' });
    await solutionFeatureDelete(user, { id: 'row-1', workspaceId: 'someone-else' });

    const scoped = recorded.filter((entry) => /crm\.solution_(features|blueprints)/.test(entry.sql));
    expect(scoped.length).toBeGreaterThan(0);
    for (const entry of scoped) {
      expect(entry.params).toContain('workspace-1');
      expect(entry.params).not.toContain('someone-else');
      // The workspace is the second bound parameter on a write: id first, then the token's uid.
      if (/^\s*with (written|removed|previous) as/.test(entry.sql)) expect(entry.params[1]).toBe('workspace-1');
    }
  });
});

describe('a blueprint step is appended under a lock', () => {
  it('locks the blueprint before reading the next position', async () => {
    const result = await solutionBlueprintStepSave(user, { blueprintId: 'blueprint-1', name: 'Discovery' });

    expect(result.status).toBe(200);
    const lock = recorded.findIndex((entry) => /from crm\.solution_blueprints[\s\S]*for update/.test(entry.sql));
    const readPosition = recorded.findIndex((entry) => /select coalesce\(max\(position\)/.test(entry.sql));
    const insert = recorded.findIndex((entry) => /insert into crm\.solution_blueprint_steps/.test(entry.sql));
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(readPosition);
    expect(readPosition).toBeLessThan(insert);
    expect((result.body as { step: { position: number } }).step.position).toBe(2);
  });
});

describe('blueprint step input validation', () => {
  it.each([0, -1, 1.5, 'invalid', false])('rejects invalid estimates %s', async (estimateDays) => {
    const result = await solutionBlueprintStepSave(user, { blueprintId: 'blueprint-1', name: 'Discovery', estimateDays });
    expect(result.status).toBe(400);
    expect(writes()).toHaveLength(0);
  });

  it.each([-1, 1.5, 'invalid', null, false])('rejects invalid positions %s', async (position) => {
    const result = await solutionBlueprintStepSave(user, { blueprintId: 'blueprint-1', name: 'Discovery', position });
    expect(result.status).toBe(400);
    expect(writes()).toHaveLength(0);
  });
});

describe('blueprint step swaps', () => {
  it('swaps two positions in one statement and records both audit rows', async () => {
    const result = await solutionBlueprintStepSave(user, { id: 'a', swapWithId: 'b' });
    expect(result.status).toBe(200);
    const swap = recorded.find((entry) => /^\s*with locked as/.test(entry.sql));
    expect(swap?.params.slice(0, 3)).toEqual(['workspace-1', 'a', 'b']);
    expect(swap?.sql).toContain('set position = other.position');
    expect(swap?.sql).toContain('insert into crm.audit_logs');
  });

  it('refuses a step swapped with itself', async () => {
    const result = await solutionBlueprintStepSave(user, { id: 'a', swapWithId: 'a' });
    expect(result.status).toBe(400);
  });
});
