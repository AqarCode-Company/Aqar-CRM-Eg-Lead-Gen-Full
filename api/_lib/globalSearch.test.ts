import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The command palette's record search, at the statement level.
 *
 * The palette sends one request per debounced term, so the two things this file pins down are the
 * ones a user cannot see and would not report: every statement is scoped by the caller's workspace
 * inside the query, and the response is capped. The isolation is proved against a real database in
 * `globalSearch.integration.test.ts`; here it is the SQL text that is read, so a predicate that
 * moves from the query into a JavaScript filter fails before it can ship.
 */
const mocks = vi.hoisted(() => {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const state: { rowsPerEntity: number } = { rowsPerEntity: 0 };
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    statements.push({ sql, params });
    const entity = /from crm\.(companies|contacts|opportunities)/.exec(sql)?.[1];
    const rows = entity
      ? Array.from({ length: state.rowsPerEntity }, (_unused, index) => ({
          id: `${entity}-${index}`,
          type: entity === 'companies' ? 'company' : entity === 'contacts' ? 'contact' : 'opportunity',
          label: `${entity} ${index}`,
          secondary: '',
          company_id: entity === 'companies' ? `${entity}-${index}` : 'company-1',
          sort_at: new Date(2026, 11, 24, 12, 0, index),
        }))
      : [];
    return { rows, rowCount: rows.length };
  });
  return { statements, state, query };
});

vi.mock('pg', () => ({
  Pool: class {
    query = mocks.query;
    on() {
      return this;
    }
    end = vi.fn(async () => undefined);
  },
}));

process.env.DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/aqar_test?sslmode=disable';

const { runGlobalSearch, closeDbPool } = await import('./db.js');

const caller = { uid: 'workspace-a', email: 'a@example.test', emailVerified: true };

function searches(): Array<{ sql: string; params: unknown[] }> {
  return mocks.statements.filter((entry) => /from crm\.(companies|contacts|opportunities)/.test(entry.sql));
}

beforeEach(() => {
  mocks.statements.length = 0;
  mocks.query.mockClear();
  mocks.state.rowsPerEntity = 0;
});

afterAll(async () => {
  await closeDbPool();
});

describe('global search', () => {
  it('scopes every statement to the caller’s workspace inside the query', async () => {
    await runGlobalSearch(caller, { query: 'نيل' });

    const statements = searches();
    expect(statements).toHaveLength(3);
    for (const statement of statements) {
      expect(statement.sql).toContain('workspace_id = $1');
      expect(statement.params[0]).toBe('workspace-a');
    }
  });

  it('matches contacts through the normalised expression, not a SQL function that does not exist', async () => {
    await runGlobalSearch(caller, { query: 'احمد' });

    const contacts = searches().find((entry) => entry.sql.includes('from crm.contacts'));
    expect(contacts).toBeDefined();
    // A predicate left as the literal `contactSearchExpression()` reached PostgreSQL as a call to a
    // function nobody created, and the whole action answered 500 for every search.
    expect(contacts?.sql).not.toMatch(/contactSearchExpression\s*\(/i);
    expect(contacts?.sql).toContain('regexp_replace');
    expect(contacts?.params[1]).toBe('%احمد%');
  });

  it('folds the term the same way the stored text was folded', async () => {
    await runGlobalSearch(caller, { query: '  شركة   النيل ٤٢ ' });

    const [companies] = searches();
    expect(companies.params[1]).toBe('%شركه النيل 42%');
  });

  it('returns nothing and reads nothing for a term shorter than two characters', async () => {
    const result = await runGlobalSearch(caller, { query: ' ن ' });

    expect(result).toEqual({ status: 200, body: { results: [] } });
    expect(searches()).toHaveLength(0);
  });

  it('caps the term at 100 characters so one keystroke cannot carry a document', async () => {
    await runGlobalSearch(caller, { query: 'ا'.repeat(500) });

    const [companies] = searches();
    expect(String(companies.params[1])).toHaveLength(102);
  });

  it('caps the merged response at twelve rows whatever the statements return', async () => {
    mocks.state.rowsPerEntity = 5;

    const result = await runGlobalSearch(caller, { query: 'نيل' });

    const body = result.body as { results: unknown[] };
    expect(body.results).toHaveLength(12);
  });

  it('answers one row per entity, each carrying its own type and company', async () => {
    mocks.state.rowsPerEntity = 1;

    const result = await runGlobalSearch(caller, { query: 'نيل' });

    const body = result.body as { results: Array<{ type: string; companyId: string | null }> };
    expect(body.results.map((row) => row.type).sort()).toEqual(['company', 'contact', 'opportunity']);
    expect(body.results.every((row) => typeof row.companyId === 'string')).toBe(true);
  });
});
