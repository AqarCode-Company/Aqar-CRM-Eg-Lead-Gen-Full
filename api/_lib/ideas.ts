/**
 * Ideas: hypotheses with their own lifecycle.
 *
 * An idea is not an opportunity (a commercial pursuit), not an assistant proposal (an AI change
 * suggestion), not a market need or pain (problem intelligence) and not a pipeline stage. The
 * ownership decision is recorded in docs/domain/idea-aggregate.md and the canonical registry.
 *
 * Every statement is scoped by the authenticated workspace; status, conversion and ownership are
 * never written by the generic field save. Transitions are conditional updates inside a
 * transaction that also records the audit row, so two concurrent requests cannot both win.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const IDEA_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'validated',
  'rejected',
  'parked',
  'converted',
  'archived',
] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_ORIGINS = [
  'user',
  'customer_feedback',
  'competitor_gap',
  'research_finding',
  'support_issue',
  'other',
] as const;

/** The only transitions the API accepts, and what each one requires. */
export const IDEA_TRANSITIONS = {
  submit: { from: ['draft'], to: 'submitted', requires: null },
  review: { from: ['submitted'], to: 'under_review', requires: null },
  validate: { from: ['under_review'], to: 'validated', requires: 'validationNotes' },
  reject: { from: ['under_review'], to: 'rejected', requires: 'reason' },
  park: { from: ['under_review'], to: 'parked', requires: 'reason' },
  reopen: { from: ['parked'], to: 'under_review', requires: null },
  archive: {
    from: ['draft', 'submitted', 'under_review', 'validated', 'rejected', 'parked'],
    to: 'archived',
    requires: null,
  },
} as const;
export type IdeaTransition = keyof typeof IDEA_TRANSITIONS;

export type TransitionCheck =
  | { ok: true; status: IdeaStatus; requires: 'reason' | 'validationNotes' | null }
  | { ok: false; code: 'unknown_transition' | 'bad_state'; error: string };

/** Pure: the next status for a transition, or why it is refused. */
export function nextIdeaStatus(current: string, transition: string): TransitionCheck {
  if (!Object.hasOwn(IDEA_TRANSITIONS, transition)) {
    return { ok: false, code: 'unknown_transition', error: 'Unknown transition.' };
  }
  const rule = IDEA_TRANSITIONS[transition as IdeaTransition];
  if (!(rule.from as readonly string[]).includes(current)) {
    return { ok: false, code: 'bad_state', error: `This idea is ${current}; it cannot ${transition}.` };
  }
  return { ok: true, status: rule.to as IdeaStatus, requires: rule.requires };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function nullableText(value: unknown, max = 4000): string | null {
  const trimmed = text(value, max);
  return trimmed ? trimmed : null;
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

const IDEA_COLUMNS = `id, title, summary, problem_statement, hypothesis, target_audience,
  expected_value, origin, origin_detail, sector_id, company_id, priority, status,
  decision_reason, validation_notes, converted_type, converted_id, converted_at,
  created_at, updated_at`;

interface IdeaRow {
  id: string;
  title: string;
  summary: string | null;
  problem_statement: string | null;
  hypothesis: string | null;
  target_audience: string | null;
  expected_value: string | null;
  origin: string;
  origin_detail: string | null;
  sector_id: string | null;
  company_id: string | null;
  priority: number;
  status: string;
  decision_reason: string | null;
  validation_notes: string | null;
  converted_type: string | null;
  converted_id: string | null;
  converted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function toIdea(row: IdeaRow) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    problemStatement: row.problem_statement,
    hypothesis: row.hypothesis,
    targetAudience: row.target_audience,
    expectedValue: row.expected_value,
    origin: row.origin,
    originDetail: row.origin_detail,
    sectorId: row.sector_id,
    companyId: row.company_id,
    priority: row.priority,
    status: row.status,
    decisionReason: row.decision_reason,
    validationNotes: row.validation_notes,
    convertedType: row.converted_type,
    convertedId: row.converted_id,
    convertedAt: row.converted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type IdeaPayload = ReturnType<typeof toIdea>;

/**
 * The screen names the thing an idea was converted into, and `idea-get` promises a conversion
 * target summary, so the payload carries the target's title next to its id. One query per page
 * instead of a join on every list, and a target that has since been deleted leaves the id as the
 * only thing to show rather than breaking the row.
 */
async function withConvertedTitles(workspaceId: string, ideas: IdeaPayload[]) {
  const targetIds = ideas
    .filter((idea) => idea.convertedType === 'opportunity' && idea.convertedId)
    .map((idea) => idea.convertedId as string);
  if (targetIds.length === 0) return ideas.map((idea) => ({ ...idea, convertedTitle: null }));
  const found = await getDbPool().query<{ id: string; title: string }>(
    `select id, title from crm.opportunities where workspace_id = $1 and id = any($2::text[])`,
    [workspaceId, targetIds],
  );
  const titles = new Map(found.rows.map((row) => [row.id, row.title]));
  return ideas.map((idea) => ({
    ...idea,
    convertedTitle: idea.convertedId ? titles.get(idea.convertedId) ?? null : null,
  }));
}

async function recordAudit(
  client: PoolClient,
  user: AuthUser,
  ideaId: string,
  action: string,
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  changedFields: string[],
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
        previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, 'idea', $5, $6::jsonb, $7::jsonb, $8)`,
    [
      randomUUID(),
      user.uid,
      user.email ?? user.uid,
      action,
      ideaId,
      JSON.stringify(previous),
      JSON.stringify(next),
      changedFields,
    ],
  );
}

export async function ideasPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['workspace_id = $1'];

  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`status = $${params.length}`);
  }
  const origin = text(payload.origin, 30);
  if (origin && origin !== 'all') {
    params.push(origin);
    clauses.push(`origin = $${params.length}`);
  }
  for (const [key, column] of [
    ['sectorId', 'sector_id'],
    ['companyId', 'company_id'],
  ] as const) {
    const value = text(payload[key], 80);
    if (value) {
      params.push(value);
      clauses.push(`${column} = $${params.length}`);
    }
  }
  const search = text(payload.search, 120);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(title ilike $${params.length} or summary ilike $${params.length} or problem_statement ilike $${params.length})`);
  }

  const cursor = asRecord(payload.cursor);
  const cursorId = text(cursor.id, 80);
  const cursorAt = text(cursor.updatedAt, 40);
  if (cursorId && cursorAt) {
    params.push(cursorAt, cursorId);
    clauses.push(`(updated_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }

  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 30, 1), 100);
  params.push(limit + 1);
  const rows = await getDbPool().query<IdeaRow>(
    `select ${IDEA_COLUMNS} from crm.ideas
      where ${clauses.join(' and ')}
      order by updated_at desc, id desc
      limit $${params.length}`,
    params,
  );
  const hasMore = rows.rows.length > limit;
  const page = hasMore ? rows.rows.slice(0, limit) : rows.rows;
  const last = page[page.length - 1];
  return {
    status: 200,
    body: {
      ideas: await withConvertedTitles(user.uid, page.map(toIdea)),
      hasMore,
      nextCursor: hasMore && last ? { updatedAt: last.updated_at, id: last.id } : null,
    },
  };
}

export async function ideaGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which idea?', 'no_id');
  const found = await getDbPool().query<IdeaRow>(
    `select ${IDEA_COLUMNS} from crm.ideas where id = $1 and workspace_id = $2`,
    [id, user.uid],
  );
  const row = found.rows[0];
  if (!row) return fail(404, 'No such idea.', 'not_found');
  const [idea] = await withConvertedTitles(user.uid, [toIdea(row)]);
  return { status: 200, body: { idea } };
}

export async function ideaSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const pool = getDbPool();
  const requestedId = text(payload.id, 80);
  const id = requestedId || randomUUID();

  const existing = await pool.query<IdeaRow>(
    `select ${IDEA_COLUMNS} from crm.ideas where id = $1 and workspace_id = $2`,
    [id, user.uid],
  );
  const current = existing.rows[0];
  if (requestedId && !current) return fail(404, 'No such idea.', 'not_found');

  const title = 'title' in payload ? text(payload.title, 160) : (current?.title ?? '');
  if (!title) return fail(400, 'A title is required.', 'title_required');

  const origin = 'origin' in payload ? text(payload.origin, 30) : (current?.origin ?? 'user');
  if (!(IDEA_ORIGINS as readonly string[]).includes(origin)) {
    return fail(400, 'Unknown origin.', 'bad_origin');
  }
  const priorityRaw = 'priority' in payload ? Number(payload.priority) : (current?.priority ?? 0);
  const priority = Number.isFinite(priorityRaw) ? Math.min(Math.max(Math.trunc(priorityRaw), 0), 100) : 0;

  const sectorId = 'sectorId' in payload ? nullableText(payload.sectorId, 80) : (current?.sector_id ?? null);
  const companyId = 'companyId' in payload ? nullableText(payload.companyId, 80) : (current?.company_id ?? null);
  if (sectorId) {
    const found = await pool.query('select 1 from crm.sectors where id = $1 and workspace_id = $2', [sectorId, user.uid]);
    if (!found.rowCount) return fail(400, 'Unknown sector.', 'bad_sector');
  }
  if (companyId) {
    const found = await pool.query('select 1 from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false', [companyId, user.uid]);
    if (!found.rowCount) return fail(400, 'Unknown company.', 'bad_company');
  }

  const pick = (key: string, max: number, fallback: string | null): string | null =>
    key in payload ? nullableText(payload[key], max) : fallback;

  const saved = await pool.query<IdeaRow>(
    `insert into crm.ideas
       (id, workspace_id, title, summary, problem_statement, hypothesis, target_audience,
        expected_value, origin, origin_detail, sector_id, company_id, priority)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     on conflict (id) do update set
       title = excluded.title,
       summary = excluded.summary,
       problem_statement = excluded.problem_statement,
       hypothesis = excluded.hypothesis,
       target_audience = excluded.target_audience,
       expected_value = excluded.expected_value,
       origin = excluded.origin,
       origin_detail = excluded.origin_detail,
       sector_id = excluded.sector_id,
       company_id = excluded.company_id,
       priority = excluded.priority,
       updated_at = now()
     where crm.ideas.workspace_id = excluded.workspace_id
     returning ${IDEA_COLUMNS}`,
    [
      id,
      user.uid,
      title,
      pick('summary', 4000, current?.summary ?? null),
      pick('problemStatement', 4000, current?.problem_statement ?? null),
      pick('hypothesis', 4000, current?.hypothesis ?? null),
      pick('targetAudience', 500, current?.target_audience ?? null),
      pick('expectedValue', 2000, current?.expected_value ?? null),
      origin,
      pick('originDetail', 1000, current?.origin_detail ?? null),
      sectorId,
      companyId,
      priority,
    ],
  );
  const row = saved.rows[0];
  if (!row) return fail(409, 'That idea id belongs to another workspace.', 'workspace_conflict');
  return { status: 200, body: { idea: toIdea(row) } };
}

export async function ideaTransition(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const transition = text(payload.transition, 30);
  if (!id || !transition) return fail(400, 'An idea and a transition are required.', 'bad_request');
  const reason = nullableText(payload.reason, 2000);
  const validationNotes = nullableText(payload.validationNotes, 4000);

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const current = await client.query<{ status: string }>(
      `select status from crm.ideas where id = $1 and workspace_id = $2 for update`,
      [id, user.uid],
    );
    const from = current.rows[0]?.status;
    if (!from) {
      await client.query('rollback');
      return fail(404, 'No such idea.', 'not_found');
    }
    const check = nextIdeaStatus(from, transition);
    if (!check.ok) {
      await client.query('rollback');
      return fail(409, check.error, check.code);
    }
    if (check.requires === 'reason' && !reason) {
      await client.query('rollback');
      return fail(400, 'A reason is required for this transition.', 'reason_required');
    }
    if (check.requires === 'validationNotes' && !validationNotes) {
      await client.query('rollback');
      return fail(400, 'Validation notes are required.', 'notes_required');
    }

    const updated = await client.query(
      `update crm.ideas
          set status = $3,
              decision_reason = coalesce($4, decision_reason),
              validation_notes = coalesce($5, validation_notes),
              updated_at = now()
        where id = $1 and workspace_id = $2 and status = $6`,
      [id, user.uid, check.status, reason, validationNotes, from],
    );
    if (!updated.rowCount) {
      await client.query('rollback');
      return fail(409, 'The idea changed while it was being updated.', 'conflict');
    }
    await recordAudit(
      client,
      user,
      id,
      `idea_${transition}`,
      { status: from },
      { status: check.status, reason, validationNotes },
      ['status'],
    );
    await client.query('commit');
    return { status: 200, body: { id, status: check.status } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function ideaConvert(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const targetType = text(payload.targetType, 30);
  const targetId = text(payload.targetId, 80);
  if (!id || !targetType || !targetId) {
    return fail(400, 'An idea, a target type and a target are required.', 'bad_request');
  }
  if (targetType !== 'opportunity') {
    return fail(400, 'Only conversion to an opportunity is implemented.', 'unsupported_target');
  }

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const current = await client.query<{ status: string; converted_type: string | null; converted_id: string | null }>(
      `select status, converted_type, converted_id from crm.ideas
        where id = $1 and workspace_id = $2 for update`,
      [id, user.uid],
    );
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such idea.', 'not_found');
    }
    if (row.converted_id) {
      await client.query('rollback');
      if (row.converted_type === targetType && row.converted_id === targetId) {
        return { status: 200, body: { id, convertedType: targetType, convertedId: targetId, alreadyConverted: true } };
      }
      return fail(409, 'This idea is already converted to another target.', 'already_converted');
    }
    if (row.status !== 'validated') {
      await client.query('rollback');
      return fail(409, 'Only a validated idea can be converted.', 'not_validated');
    }
    const target = await client.query(
      'select 1 from crm.opportunities where id = $1 and workspace_id = $2 and is_deleted = false',
      [targetId, user.uid],
    );
    if (!target.rowCount) {
      await client.query('rollback');
      return fail(400, 'Unknown opportunity.', 'bad_target');
    }

    const updated = await client.query(
      `update crm.ideas
          set status = 'converted', converted_type = $3, converted_id = $4, converted_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'validated' and converted_id is null`,
      [id, user.uid, targetType, targetId],
    );
    if (!updated.rowCount) {
      await client.query('rollback');
      return fail(409, 'The idea changed while it was being converted.', 'conflict');
    }
    await recordAudit(
      client,
      user,
      id,
      'idea_convert',
      { status: 'validated' },
      { status: 'converted', convertedType: targetType, convertedId: targetId },
      ['status', 'converted_type', 'converted_id'],
    );
    await client.query('commit');
    return { status: 200, body: { id, status: 'converted', convertedType: targetType, convertedId: targetId } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') {
      return fail(409, 'That target is already converted from another idea.', 'target_taken');
    }
    throw error;
  } finally {
    client.release();
  }
}
