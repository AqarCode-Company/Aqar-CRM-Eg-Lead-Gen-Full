/**
 * Solution Studio: the brief, its requirements and its risks.
 *
 * docs/architecture/general-plan.md defines Application 03 as Solution Design - Problem-to-Solution
 * Mapping, Solution Brief, Requirements, Scope Management, Feasibility Assessment, Risk Assessment
 * and Solution Versions. Scope and feasibility are fields on the brief: they are one assessment of
 * one solution, and a row per assessment would have to be joined back to answer the only question
 * the screen asks. Requirements and risks are rows, because there are many per brief.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified Firebase token - never from the request body. A brief is never deleted here; a
 * status transition is what retires one.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export const BRIEF_STATUSES = ['draft', 'review', 'approved', 'archived'] as const;
export type BriefStatus = (typeof BRIEF_STATUSES)[number];

export const FEASIBILITY_VERDICTS = ['unknown', 'feasible', 'conditional', 'infeasible'] as const;
export const REQUIREMENT_KINDS = ['functional', 'non_functional'] as const;
export const REQUIREMENT_PRIORITIES = ['must', 'should', 'could', 'wont'] as const;
export const RISK_SEVERITIES = ['low', 'medium', 'high'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

/** One of `allowed`, or the fallback when the payload did not name one. Pure, so it is tested. */
export function oneOf<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fallback: T[number],
): T[number] {
  const candidate = text(value, 40);
  return (allowed as readonly string[]).includes(candidate) ? (candidate as T[number]) : fallback;
}

export interface BriefRow {
  id: string;
  workspace_id: string;
  title: string;
  problem: string;
  proposed_solution: string;
  scope_included: string;
  scope_excluded: string;
  feasibility_verdict: string;
  feasibility_notes: string;
  status: string;
  created_at: Date;
  updated_at: Date;
  requirement_count?: string;
  risk_count?: string;
}

const BRIEF_COLUMNS = `b.id, b.workspace_id, b.title, b.problem, b.proposed_solution,
  b.scope_included, b.scope_excluded, b.feasibility_verdict, b.feasibility_notes, b.status,
  b.created_at, b.updated_at`;

function toBrief(row: BriefRow) {
  return {
    id: row.id,
    title: row.title,
    problem: row.problem,
    proposedSolution: row.proposed_solution,
    scopeIncluded: row.scope_included,
    scopeExcluded: row.scope_excluded,
    feasibilityVerdict: row.feasibility_verdict,
    feasibilityNotes: row.feasibility_notes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    requirementCount: row.requirement_count === undefined ? undefined : Number(row.requirement_count),
    riskCount: row.risk_count === undefined ? undefined : Number(row.risk_count),
  };
}

export async function solutionBriefsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['b.workspace_id = $1'];
  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`b.status = $${params.length}`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 100);
  params.push(limit);
  const rows = await getDbPool().query<BriefRow>(
    `select ${BRIEF_COLUMNS},
            (select count(*) from crm.solution_requirements r
              where r.workspace_id = b.workspace_id and r.brief_id = b.id) as requirement_count,
            (select count(*) from crm.solution_risks k
              where k.workspace_id = b.workspace_id and k.brief_id = b.id) as risk_count
       from crm.solution_briefs b
      where ${clauses.join(' and ')}
      order by b.updated_at desc, b.id desc
      limit $${params.length}`,
    params,
  );
  return { status: 200, body: { briefs: rows.rows.map(toBrief) } };
}

export async function solutionBriefGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which brief?', 'no_id');
  const pool = getDbPool();
  const found = await pool.query<BriefRow>(
    `select ${BRIEF_COLUMNS} from crm.solution_briefs b where b.id = $1 and b.workspace_id = $2`,
    [id, user.uid],
  );
  const row = found.rows[0];
  if (!row) return fail(404, 'No such brief.', 'not_found');
  const [requirements, risks] = await Promise.all([
    pool.query<{ id: string; kind: string; statement: string; priority: string; created_at: Date }>(
      `select id, kind, statement, priority, created_at from crm.solution_requirements
        where workspace_id = $1 and brief_id = $2 order by created_at, id`,
      [user.uid, id],
    ),
    pool.query<{ id: string; description: string; severity: string; mitigation: string; created_at: Date }>(
      `select id, description, severity, mitigation, created_at from crm.solution_risks
        where workspace_id = $1 and brief_id = $2 order by created_at, id`,
      [user.uid, id],
    ),
  ]);
  return {
    status: 200,
    body: {
      brief: toBrief(row),
      requirements: requirements.rows.map((item) => ({
        id: item.id,
        kind: item.kind,
        statement: item.statement,
        priority: item.priority,
        createdAt: item.created_at,
      })),
      risks: risks.rows.map((item) => ({
        id: item.id,
        description: item.description,
        severity: item.severity,
        mitigation: item.mitigation,
        createdAt: item.created_at,
      })),
    },
  };
}

export async function solutionBriefSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const pool = getDbPool();
  const requestedId = text(payload.id, 80);
  const id = requestedId || randomUUID();

  const existing = await pool.query<BriefRow>(
    `select ${BRIEF_COLUMNS} from crm.solution_briefs b where b.id = $1 and b.workspace_id = $2`,
    [id, user.uid],
  );
  const current = existing.rows[0];
  if (requestedId && !current) return fail(404, 'No such brief.', 'not_found');

  const title = 'title' in payload ? text(payload.title, 200) : (current?.title ?? '');
  if (!title) return fail(400, 'A title is required.', 'title_required');

  const pick = (key: string, column: keyof BriefRow, max = 4000): string =>
    key in payload ? text(payload[key], max) : ((current?.[column] as string | undefined) ?? '');
  const status = 'status' in payload
    ? oneOf(payload.status, BRIEF_STATUSES, 'draft')
    : ((current?.status as BriefStatus | undefined) ?? 'draft');
  const verdict = 'feasibilityVerdict' in payload
    ? oneOf(payload.feasibilityVerdict, FEASIBILITY_VERDICTS, 'unknown')
    : (current?.feasibility_verdict ?? 'unknown');

  const saved = await pool.query<BriefRow>(
    `insert into crm.solution_briefs
       (id, workspace_id, title, problem, proposed_solution, scope_included, scope_excluded,
        feasibility_verdict, feasibility_notes, status, created_by_uid)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $2)
     on conflict (workspace_id, id) do update
       set title = excluded.title,
           problem = excluded.problem,
           proposed_solution = excluded.proposed_solution,
           scope_included = excluded.scope_included,
           scope_excluded = excluded.scope_excluded,
           feasibility_verdict = excluded.feasibility_verdict,
           feasibility_notes = excluded.feasibility_notes,
           status = excluded.status,
           updated_at = now()
     returning ${BRIEF_COLUMNS.replace(/b\./g, '')}`,
    [
      id,
      user.uid,
      title,
      pick('problem', 'problem'),
      pick('proposedSolution', 'proposed_solution'),
      pick('scopeIncluded', 'scope_included'),
      pick('scopeExcluded', 'scope_excluded'),
      verdict,
      pick('feasibilityNotes', 'feasibility_notes'),
      status,
    ],
  );
  return { status: 200, body: { brief: toBrief(saved.rows[0]) } };
}

export async function solutionRequirementSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const statement = text(payload.statement, 500);
  if (!statement) return fail(400, 'A requirement statement is required.', 'statement_required');
  const pool = getDbPool();
  const brief = await pool.query('select 1 from crm.solution_briefs where id = $1 and workspace_id = $2', [briefId, user.uid]);
  if (!brief.rowCount) return fail(404, 'No such brief.', 'not_found');
  const inserted = await pool.query<{ id: string; kind: string; statement: string; priority: string; created_at: Date }>(
    `insert into crm.solution_requirements (id, workspace_id, brief_id, kind, statement, priority, created_by_uid)
     values ($1, $2, $3, $4, $5, $6, $2)
     returning id, kind, statement, priority, created_at`,
    [
      randomUUID(),
      user.uid,
      briefId,
      oneOf(payload.kind, REQUIREMENT_KINDS, 'functional'),
      statement,
      oneOf(payload.priority, REQUIREMENT_PRIORITIES, 'should'),
    ],
  );
  const row = inserted.rows[0];
  return {
    status: 200,
    body: { requirement: { id: row.id, kind: row.kind, statement: row.statement, priority: row.priority, createdAt: row.created_at } },
  };
}

export async function solutionRiskSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const description = text(payload.description, 500);
  if (!description) return fail(400, 'A risk description is required.', 'description_required');
  const pool = getDbPool();
  const brief = await pool.query('select 1 from crm.solution_briefs where id = $1 and workspace_id = $2', [briefId, user.uid]);
  if (!brief.rowCount) return fail(404, 'No such brief.', 'not_found');
  const inserted = await pool.query<{ id: string; description: string; severity: string; mitigation: string; created_at: Date }>(
    `insert into crm.solution_risks (id, workspace_id, brief_id, description, severity, mitigation, created_by_uid)
     values ($1, $2, $3, $4, $5, $6, $2)
     returning id, description, severity, mitigation, created_at`,
    [
      randomUUID(),
      user.uid,
      briefId,
      description,
      oneOf(payload.severity, RISK_SEVERITIES, 'medium'),
      text(payload.mitigation, 1000),
    ],
  );
  const row = inserted.rows[0];
  return {
    status: 200,
    body: { risk: { id: row.id, description: row.description, severity: row.severity, mitigation: row.mitigation, createdAt: row.created_at } },
  };
}
