import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { insertSolutionBrief } from './solutions.js';

const id = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 80) : '';
const failure = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

/** Read either end of the same relationship, or change it atomically with its audit entry. */
export async function researchBriefLinks(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const briefId = id(input.briefId);
  const findingId = id(input.findingId);
  const projectId = id(input.projectId);
  const operation = input.operation ?? 'read';
  const pool = getDbPool();
  if (operation === 'brief-options') {
    const search = id(input.search);
    const rows = await pool.query(
      `select id, title from crm.solution_briefs
        where workspace_id = $1 and ($2 = '' or position(lower($2) in lower(title)) > 0)
        order by updated_at desc, id desc limit 100`, [user.uid, search],
    );
    return { status: 200, body: { briefs: rows.rows } };
  }
  if (operation === 'read') {
    if (Boolean(briefId) === Boolean(projectId)) return failure(400, 'invalid_scope', 'Choose a brief or research project.');
    const exists = briefId
      ? await pool.query('select 1 from crm.solution_briefs where workspace_id = $1 and id = $2', [user.uid, briefId])
      : await pool.query('select 1 from crm.research_projects where workspace_id = $1 and id = $2', [user.uid, projectId]);
    if (!exists.rowCount) return failure(404, 'not_found', 'Record not found.');
    const links = await pool.query(
      `select f.id as "findingId", f.body as "findingBody", f.project_id as "projectId",
              b.id as "briefId", b.title as "briefTitle"
         from crm.research_brief_links l
         join crm.research_findings f on f.workspace_id = l.workspace_id and f.id = l.finding_id
         join crm.solution_briefs b on b.workspace_id = l.workspace_id and b.id = l.brief_id
        where l.workspace_id = $1 and ($2::text = '' or l.brief_id = $2)
          and ($3::text = '' or f.project_id = $3)
        order by l.created_at, f.id, b.id`, [user.uid, briefId, projectId],
    );
    return { status: 200, body: { links: links.rows } };
  }
  if (operation !== 'link' && operation !== 'unlink' && operation !== 'create') return failure(400, 'invalid_operation', 'Unknown operation.');
  if (!findingId || (operation !== 'create' && !briefId)) return failure(400, 'missing_id', 'Choose a finding and a brief.');
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await pool.connect();
  try {
    await client.query('begin');
    let targetBriefId = briefId;
    if (operation === 'create') {
      const finding = await client.query<{ body: string }>(
        'select body from crm.research_findings where workspace_id = $1 and id = $2 for key share',
        [user.uid, findingId],
      );
      if (!finding.rows[0]) {
        await client.query('rollback');
        return failure(404, 'not_found', 'Finding not found.');
      }
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      if (!title || title.length > 200) {
        await client.query('rollback');
        return failure(400, 'invalid_title', 'A title of at most 200 characters is required.');
      }
      targetBriefId = (await insertSolutionBrief(client, user, { title })).id;
    }
    const parents = await client.query(
      `select f.id from crm.research_findings f
         cross join crm.solution_briefs b
        where f.workspace_id = $1 and f.id = $2 and b.workspace_id = $1 and b.id = $3
        for key share of f, b`, [user.uid, findingId, targetBriefId],
    );
    if (!parents.rowCount) {
      await client.query('rollback');
      return failure(404, 'not_found', 'Finding or brief not found.');
    }
    const changed = operation !== 'unlink'
      ? await client.query(`insert into crm.research_brief_links (workspace_id, finding_id, brief_id, created_by_uid)
          values ($1, $2, $3, $1) on conflict do nothing returning finding_id`, [user.uid, findingId, targetBriefId])
      : await client.query(`delete from crm.research_brief_links where workspace_id = $1 and finding_id = $2 and brief_id = $3
          returning finding_id`, [user.uid, findingId, briefId]);
    if (changed.rowCount) {
      await client.query(
        `insert into crm.audit_logs
          (id, workspace_id, actor_type, actor_label, action, entity, entity_id, new_values, changed_fields)
          values ($1, $2, 'user', $3, $4, 'solution_briefs', $5, $6::jsonb, array['research_finding_links'])`,
        [randomUUID(), user.uid, user.email ?? user.uid, `research_brief_${operation}`, targetBriefId,
          JSON.stringify({ findingId, linked: operation !== 'unlink' })],
      );
    }
    await client.query('commit');
    return { status: 200, body: operation === 'create'
      ? { changed: true, briefId: targetBriefId } : { changed: Boolean(changed.rowCount) } };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
