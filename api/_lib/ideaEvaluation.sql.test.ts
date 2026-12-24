import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The evaluation statement, without a database.
 *
 * Two things this pins that a mocked service cannot: the workspace comes from the authenticated
 * identity and never from the body, and the evaluation and its audit row are one statement. The
 * second is the whole point of the action - a requirement in this repository can currently vanish
 * with nothing recorded, because its action writes no audit row - so the test asserts the `update`
 * and the `insert into crm.audit_logs` arrive together, in one call.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
/** The row the update returns; the audit CTE is counted through the same result. */
let evaluatedRow: Record<string, unknown> | null = null;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    // The evaluation statement carries both the update and the audit insert, so the CTE is matched
    // before the audit insert is: an audit-only statement is the one with no `with previous as`.
    if (/with previous as/.test(sql)) return { rows: evaluatedRow ? [evaluatedRow] : [], rowCount: evaluatedRow ? 1 : 0 };
    if (/insert into crm\.audit_logs/.test(sql)) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  },
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: async () => null }));

const { ideaEvaluate, ideaScore } = await import('./ideas.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

const stored = {
  id: 'idea-1',
  title: 'فكرة',
  summary: null,
  problem_statement: null,
  hypothesis: null,
  target_audience: null,
  expected_value: null,
  origin: 'user',
  origin_detail: null,
  sector_id: 'sector-1',
  company_id: null,
  priority: 10,
  status: 'draft',
  decision_reason: null,
  validation_notes: null,
  converted_type: null,
  converted_id: null,
  converted_at: null,
  evaluation_impact: 4,
  evaluation_confidence: 3,
  evaluation_effort: 2,
  evaluation_sector_id: 'sector-1',
  evaluation_notes: 'worth it',
  evaluated_at: new Date('2026-12-24T10:00:00.000Z'),
  evaluated_by: 'owner@example.invalid',
  created_at: new Date('2026-12-20T10:00:00.000Z'),
  updated_at: new Date('2026-12-24T10:00:00.000Z'),
  audit_rows: 1,
};

beforeEach(() => {
  recorded.length = 0;
  evaluatedRow = stored;
});

describe('ideaScore', () => {
  it('is impact x confidence x ease, normalised to 100', () => {
    // 5 x 5 x (6 - 1) = 125, the maximum.
    expect(ideaScore(5, 5, 1)).toBe(100);
    // 1 x 1 x (6 - 5) = 1, the minimum.
    expect(ideaScore(1, 1, 5)).toBe(0.8);
    // 4 x 3 x 4 = 48 of 125.
    expect(ideaScore(4, 3, 2)).toBe(38.4);
  });

  it('rewards less effort at the same impact and confidence', () => {
    expect(ideaScore(4, 4, 1)).toBeGreaterThan(ideaScore(4, 4, 4));
  });
});

describe('idea-evaluate', () => {
  it('writes the evaluation and its audit row in one statement', async () => {
    const result = await ideaEvaluate(user as never, { id: 'idea-1', impact: 4, confidence: 3, effort: 2, notes: 'worth it' });

    expect(result.status).toBe(200);
    expect(recorded).toHaveLength(1);
    const { sql, params } = recorded[0];
    expect(sql).toContain('update crm.ideas');
    expect(sql).toContain('insert into crm.audit_logs');
    // One call means one statement: there is no window in which the score exists and the record of
    // who gave it does not.
    expect(sql.indexOf('insert into crm.audit_logs')).toBeGreaterThan(sql.indexOf('update crm.ideas'));
    expect(params[0]).toBe('idea-1');
    expect(params[1]).toBe('workspace-1');
    expect(params.slice(2, 5)).toEqual([4, 3, 2]);
  });

  it('takes the workspace from the identity, never from the body', async () => {
    await ideaEvaluate(user as never, {
      id: 'idea-1',
      impact: 2,
      confidence: 2,
      effort: 2,
      workspaceId: 'someone-else',
      workspace_id: 'someone-else',
    });
    const { params } = recorded[0];
    expect(params[1]).toBe('workspace-1');
    expect(params).not.toContain('someone-else');
  });

  it('returns the score the stored criteria produce', async () => {
    const result = await ideaEvaluate(user as never, { id: 'idea-1', impact: 4, confidence: 3, effort: 2 });
    const idea = (result.body as { idea: { evaluation: { score: number } } }).idea;
    expect(idea.evaluation.score).toBe(38.4);
  });

  it('refuses a criterion outside 1 to 5 without touching the database', async () => {
    for (const payload of [
      { id: 'idea-1', impact: 0, confidence: 3, effort: 3 },
      { id: 'idea-1', impact: 6, confidence: 3, effort: 3 },
      { id: 'idea-1', impact: 2.5, confidence: 3, effort: 3 },
      { id: 'idea-1', impact: 'high', confidence: 3, effort: 3 },
    ]) {
      const result = await ideaEvaluate(user as never, payload);
      expect(result.status).toBe(400);
      expect((result.body as { code: string }).code).toBe('invalid_criteria');
    }
    expect(recorded).toHaveLength(0);
  });

  it('answers 404 when the idea is not in this workspace', async () => {
    evaluatedRow = null;
    const result = await ideaEvaluate(user as never, { id: 'idea-1', impact: 3, confidence: 3, effort: 3 });
    expect(result.status).toBe(404);
  });
});
