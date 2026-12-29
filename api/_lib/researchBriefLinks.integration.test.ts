import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('research finding to solution brief (PostgreSQL)', () => {
  const a = 'research-link-a-' + randomUUID();
  const b = 'research-link-b-' + randomUUID();
  const user = { uid: a, email: a + '@example.invalid', emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let links: typeof import('./researchBriefLinks').researchBriefLinks;
  let projectId: string;
  let findingId: string;
  let briefId: string;
  let foreignBrief: string;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const db = await import('./db');
    pool = db.getDbPool();
    links = (await import('./researchBriefLinks')).researchBriefLinks;
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [a, user.email, b, b + '@example.invalid']);
    projectId = (await pool.query<{ id: string }>(
      "insert into crm.research_projects (workspace_id,title,created_by_uid,id) values ($1,'Study',$1,$2) returning id", [a, randomUUID()])).rows[0].id;
    findingId = (await pool.query<{ id: string }>(
      "insert into crm.research_findings (workspace_id,project_id,body,created_by_uid,id) values ($1,$2,'Finding',$1,$3) returning id", [a, projectId, randomUUID()])).rows[0].id;
    briefId = (await pool.query<{ id: string }>(
      "insert into crm.solution_briefs (workspace_id,title,created_by_uid) values ($1,'Brief',$1) returning id", [a])).rows[0].id;
    foreignBrief = (await pool.query<{ id: string }>(
      "insert into crm.solution_briefs (workspace_id,title,created_by_uid) values ($1,'Other',$1) returning id", [b])).rows[0].id;
  });
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[a, b]]);
      await (await import('./db')).closeDbPool();
    }
  });
  it('reads the same link from both applications without duplicating records', async () => {
    expect((await links(user, { operation: 'link', findingId, briefId })).body).toEqual({ changed: true });
    expect((await links(user, { operation: 'link', findingId, briefId })).body).toEqual({ changed: false });
    const fromResearch = await links(user, { projectId });
    const fromSolution = await links(user, { briefId });
    const expected = { links: [{ findingId, findingBody: 'Finding', projectId, briefId, briefTitle: 'Brief' }] };
    expect(fromResearch.body).toEqual(expected);
    expect(fromSolution.body).toEqual(expected);
    const count = await pool.query('select count(*)::int as n from crm.research_findings where workspace_id=$1', [a]);
    expect(count.rows[0].n).toBe(1);
  });
  it('rejects cross-workspace links in the API and database', async () => {
    expect((await links(user, { operation: 'link', findingId, briefId: foreignBrief })).status).toBe(404);
    await expect(pool.query(
      'insert into crm.research_brief_links (workspace_id,finding_id,brief_id,created_by_uid) values ($1,$2,$3,$1)',
      [a, findingId, foreignBrief],
    )).rejects.toMatchObject({ code: '23503' });
    expect((await links({ ...user, uid: b }, { briefId })).status).toBe(404);
  });
  it('unlinks without deleting either canonical record and audits both changes', async () => {
    expect((await links(user, { operation: 'unlink', findingId, briefId })).body).toEqual({ changed: true });
    expect((await links(user, { briefId })).body).toEqual({ links: [] });
    const audit = await pool.query(
      "select action from crm.audit_logs where workspace_id=$1 and entity_id=$2 and action in ('research_brief_link','research_brief_unlink')",
      [a, briefId],
    );
    expect(audit.rowCount).toBe(2);
    expect((await pool.query('select 1 from crm.research_findings where workspace_id=$1 and id=$2', [a, findingId])).rowCount).toBe(1);
  });
  it('creates a brief and its link in one transaction from an existing finding', async () => {
    expect((await links(user, { operation: 'create', findingId, title: '' })).status).toBe(400);
    const created = await links(user, { operation: 'create', findingId, title: 'New solution' });
    expect(created.status).toBe(200);
    const { briefId: createdId } = created.body as { briefId: string };
    expect((await links(user, { briefId: createdId })).body).toEqual({
      links: [{ findingId, findingBody: 'Finding', projectId, briefId: createdId, briefTitle: 'New solution' }],
    });
    const audit = await pool.query('select new_values from crm.audit_logs where workspace_id=$1 and entity_id=$2', [a, createdId]);
    expect(audit.rows[0].new_values).toEqual({ findingId, linked: true });
    expect((await links({ ...user, uid: b }, { operation: 'create', findingId, title: 'Forbidden' })).status).toBe(404);
  });
});
