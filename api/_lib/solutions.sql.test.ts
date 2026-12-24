import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The statement the brief list builds, without a database.
 *
 * This exists because the status filter shipped broken and the gate stayed green: the query was
 * assembled as `b.status = 2` instead of `b.status = $2`, a text column compared to an integer,
 * which PostgreSQL refuses. Every mocked app test passes through a stubbed service and every
 * integration test needs a database, so nothing exercised the statement itself.
 *
 * A recording pool is enough to see it: the SQL is what is asserted, and the parameter binding is
 * the whole difference between a working filter and a 503.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    return { rows: [], rowCount: 0 };
  },
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { solutionBriefsPage } = await import('./solutions.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

beforeEach(() => {
  recorded.length = 0;
});

describe('the brief list statement', () => {
  it('binds the status filter as a parameter, not as a literal', async () => {
    const result = await solutionBriefsPage(user as never, { status: 'approved' });

    expect(result.status).toBe(200);
    expect(recorded).toHaveLength(1);
    const { sql, params } = recorded[0];
    expect(sql).toContain('b.status = $2');
    // A bare number here is the defect: `status = 2` compares text to integer and the query dies.
    expect(sql).not.toMatch(/b\.status = \d/);
    // The workspace, the status, then the page size: the filter is bound where it belongs.
    expect(params.slice(0, 2)).toEqual(['workspace-1', 'approved']);
  });

  it('leaves the statement unfiltered for "all", and refuses a status the schema does not allow', async () => {
    const all = await solutionBriefsPage(user as never, { status: 'all' });
    expect(all.status).toBe(200);
    expect(recorded[0].sql).not.toContain('b.status =');

    const bad = await solutionBriefsPage(user as never, { status: 'submitted' });
    expect(bad.status).toBe(400);
    expect((bad.body as { code?: string }).code).toBe('invalid_status');
    // Refused before any statement was built.
    expect(recorded).toHaveLength(1);
  });

  it('always scopes the statement to the authenticated workspace', async () => {
    await solutionBriefsPage(user as never, { status: 'draft' });
    expect(recorded[0].sql).toContain('b.workspace_id = $1');
    expect(recorded[0].params[0]).toBe('workspace-1');
  });
});
