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
/** The row a brief write returns, when a test wants to see what a successful save stored. */
let savedBrief: Record<string, unknown> | null = null;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*(update|insert into) crm\.solution_briefs/.test(sql)) {
      return { rows: savedBrief ? [savedBrief] : [], rowCount: savedBrief ? 1 : 0 };
    }
    return { rows: [], rowCount: 0 };
  },
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { solutionBriefSave, solutionBriefsPage, solutionRequirementSave, solutionRiskSave } = await import('./solutions.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

beforeEach(() => {
  recorded.length = 0;
  savedBrief = null;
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

describe('a value longer than its column', () => {
  const briefRow = {
    id: 'brief-1',
    workspace_id: 'workspace-1',
    title: 'Hotel onboarding',
    problem: '',
    proposed_solution: '',
    scope_included: '',
    scope_excluded: '',
    feasibility_verdict: 'unknown',
    feasibility_notes: '',
    status: 'draft',
    created_at: new Date('2026-12-24T00:00:00.000Z'),
    updated_at: new Date('2026-12-24T00:00:00.000Z'),
  };

  it('refuses an overlong title on update instead of storing a shortened one', async () => {
    const result = await solutionBriefSave(user as never, { id: 'brief-1', title: 'x'.repeat(201) });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('too_long');
    expect((result.body as { error: string }).error).toContain('title');
    // Refused before any write: a truncation would have answered 200 with 200 of the 201 characters.
    expect(recorded.some((entry) => /^\s*(update|insert into) crm\.solution_briefs/.test(entry.sql))).toBe(false);
  });

  it('refuses an overlong title on create, before inserting', async () => {
    const result = await solutionBriefSave(user as never, { title: 'x'.repeat(201) });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('too_long');
    expect(recorded.some((entry) => /^\s*insert into crm\.solution_briefs/.test(entry.sql))).toBe(false);
  });

  it('keeps a title at the limit exactly as it was sent', async () => {
    const title = 'y'.repeat(200);
    savedBrief = { ...briefRow, title };

    const result = await solutionBriefSave(user as never, { id: 'brief-1', title });

    expect(result.status).toBe(200);
    expect((result.body as { brief: { title: string } }).brief.title).toBe(title);
    const update = recorded.find((entry) => /^\s*update crm\.solution_briefs/.test(entry.sql));
    expect(update?.params).toContain(title);
  });

  it('refuses an overlong requirement statement and an overlong risk, before inserting either', async () => {
    const requirement = await solutionRequirementSave(user as never, {
      briefId: 'brief-1',
      statement: 's'.repeat(501),
    });
    expect(requirement.status).toBe(400);
    expect((requirement.body as { code?: string }).code).toBe('too_long');
    expect((requirement.body as { error: string }).error).toContain('statement');

    const description = await solutionRiskSave(user as never, {
      briefId: 'brief-1',
      description: 'd'.repeat(501),
    });
    expect(description.status).toBe(400);
    expect((description.body as { error: string }).error).toContain('description');

    const mitigation = await solutionRiskSave(user as never, {
      briefId: 'brief-1',
      description: 'Vendor lock-in',
      mitigation: 'm'.repeat(1001),
    });
    expect(mitigation.status).toBe(400);
    expect((mitigation.body as { error: string }).error).toContain('mitigation');

    expect(recorded.some((entry) => /^\s*insert into crm\.solution_(requirements|risks)/.test(entry.sql))).toBe(false);
  });
});
