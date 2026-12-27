import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What a research write actually puts in the database, without a database.
 *
 * Two defects lived here and the gate was green on both. `researchProjectSave`'s update wrote every
 * column from the payload, so a request naming only a title cleared the summary, both dates, the
 * idea, the company and the scope; and the client-scope guard could not fire, because the scope was
 * defaulted before it was read. The item and finding saves wrote no audit row at all, while every
 * other path in the module wrote one. Neither is reachable from a mocked app test, and an
 * integration test needs a database - a recording pool sees the statements themselves.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let stored: Record<string, unknown> = {};
let itemRow: Record<string, unknown> | null = null;
let findingRow: Record<string, unknown> | null = null;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/select is_demo from crm\.workspaces/.test(sql)) return { rows: [{ is_demo: false }], rowCount: 1 };
    if (/select status from crm\.research_projects/.test(sql)) return { rows: [{ status: 'draft' }], rowCount: 1 };
    if (/update crm\.research_projects set updated_at = now\(\)/.test(sql)) return { rows: [], rowCount: 1 };
    if (/to_char\(starts_on/.test(sql)) return { rows: [stored], rowCount: stored ? 1 : 0 };
    if (/^\s*select 1 from crm\.companies/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/^\s*select 1 from crm\.ideas/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/select kind, state from crm\.research_items/.test(sql)) return { rows: itemRow ? [itemRow] : [], rowCount: itemRow ? 1 : 0 };
    if (/select body, certainty, question_id from crm\.research_findings/.test(sql)) {
      return { rows: findingRow ? [findingRow] : [], rowCount: findingRow ? 1 : 0 };
    }
    if (/select id from crm\.evidence_sources/.test(sql)) return { rows: (params?.[1] as string[]).map((id) => ({ id })), rowCount: (params?.[1] as string[]).length };
    if (/select 1 from crm\.research_items/.test(sql)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (/select id from updated|select id from inserted/.test(sql)) return { rows: [{ id: 'row-1' }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  },
  connect: async () => ({ query: pool.query, release: () => {} }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { researchFindingSave, researchItemSave, researchProjectSave } = await import('./research.js');
const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

const written = (pattern: RegExp) => recorded.find((entry) => pattern.test(entry.sql));

beforeEach(() => {
  recorded.length = 0;
  stored = {
    title: 'Client research', summary: 'Kept summary', scope: 'client',
    company_id: 'company-1', idea_id: null, starts_on: '2026-12-01', due_on: '2026-12-31',
  };
  itemRow = { kind: 'question', state: 'open' };
  findingRow = { body: 'Rates rose', certainty: 'assumption', question_id: null };
});

describe('updating a research project', () => {
  it('writes only the fields the request names', async () => {
    expect((await researchProjectSave(user, { id: 'p-1', title: 'Renamed' })).status).toBe(200);
    const write = written(/with previous as \(\s*select title, summary, scope/);
    expect(write).toBeDefined();
    const assignments = write!.sql.slice(write!.sql.indexOf('update crm.research_projects set'), write!.sql.indexOf('returning id, title'));
    expect(assignments).toContain('title = $3');
    for (const column of ['summary', 'scope', 'company_id', 'idea_id', 'starts_on', 'due_on']) {
      expect(assignments).not.toContain(`${column} =`);
    }
  });

  it('keeps a client project client when the request does not name the scope', async () => {
    // The stored row is client with a company; nothing in the request says otherwise, so nothing refuses it.
    expect((await researchProjectSave(user, { id: 'p-1', summary: 'New summary' })).status).toBe(200);
    const write = written(/with previous as \(\s*select title, summary, scope/);
    expect(write!.sql).not.toContain('scope =');
    expect(write!.sql).not.toContain('company_id =');
  });

  it('still refuses client research with no company, and a save that names nothing', async () => {
    expect(await researchProjectSave(user, { id: 'p-1', companyId: '' })).toMatchObject({
      status: 400, body: { code: 'company_required' },
    });
    expect(await researchProjectSave(user, { id: 'p-1' })).toMatchObject({ status: 400, body: { code: 'no_fields' } });
  });

  it('writes the audit row in the same statement as the update', async () => {
    await researchProjectSave(user, { id: 'p-1', title: 'Renamed' });
    const write = written(/with previous as \(\s*select title, summary, scope/);
    expect(write!.sql).toContain('insert into crm.audit_logs');
    expect(write!.sql).toContain("'research_updated'");
    expect(write!.params).toContainEqual(['title']);
  });
});

describe('saving an item or a finding', () => {
  it('writes the item and its audit row together, on update and on insert', async () => {
    expect((await researchItemSave(user, { projectId: 'p-1', id: 'i-1', body: 'Reworded' })).status).toBe(200);
    const update = written(/with previous as \(\s*select kind, body, state, note/);
    expect(update!.sql).toContain("'research_item_updated'");
    expect(update!.sql).toContain('insert into crm.audit_logs');

    expect((await researchItemSave(user, { projectId: 'p-1', kind: 'question', body: 'New question' })).status).toBe(200);
    const insert = written(/with inserted as \(\s*insert into crm\.research_items/);
    expect(insert!.sql).toContain("'research_item_added'");
    expect(insert!.sql).toContain('insert into crm.audit_logs');
  });

  it('writes the finding and its audit row together, on update and on insert', async () => {
    expect((await researchFindingSave(user, { projectId: 'p-1', id: 'f-1', body: 'Rates rose 12%' })).status).toBe(200);
    const update = written(/with previous as \(\s*select body, certainty, question_id/);
    expect(update!.sql).toContain("'research_finding_updated'");
    expect(update!.sql).toContain('insert into crm.audit_logs');

    expect((await researchFindingSave(user, { projectId: 'p-1', body: 'New finding' })).status).toBe(200);
    const insert = written(/with inserted as \(\s*insert into crm\.research_findings/);
    expect(insert!.sql).toContain("'research_finding_added'");
    expect(insert!.sql).toContain('insert into crm.audit_logs');
  });
});
