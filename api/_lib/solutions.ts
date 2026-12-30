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
import type { Pool, PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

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

/**
 * True when a supplied string is longer than the column allows.
 *
 * `text()` truncates so that a value always fits, but a title cut from 250 characters to 200 is
 * stored as words the author did not write, and the screen then shows the shortened version back as
 * if it were theirs. A save that is handed a longer value refuses it instead.
 */
export function overlong(value: unknown, max: number): boolean {
  return typeof value === 'string' && value.trim().length > max;
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

/**
 * The brief's text fields, with the column each writes and the length it allows. The update path
 * builds its assignments from this list, and the length check reads the same list, so a field
 * cannot be added to one without the other.
 */
const BRIEF_TEXT_FIELDS: ReadonlyArray<{ key: string; column: string; max: number }> = [
  { key: 'title', column: 'title', max: 200 },
  { key: 'problem', column: 'problem', max: 4000 },
  { key: 'proposedSolution', column: 'proposed_solution', max: 4000 },
  { key: 'scopeIncluded', column: 'scope_included', max: 4000 },
  { key: 'scopeExcluded', column: 'scope_excluded', max: 4000 },
  { key: 'feasibilityNotes', column: 'feasibility_notes', max: 4000 },
  { key: 'status', column: 'status', max: 20 },
  { key: 'feasibilityVerdict', column: 'feasibility_verdict', max: 40 },
];

/** The refusal for a set of overlong fields, or null when every named field fits. */
function tooLongFailure(
  payload: Record<string, unknown>,
  fields: ReadonlyArray<{ key: string; max: number }>,
): DbApiResult | null {
  const overlongFields = fields
    .filter((field) => Object.prototype.hasOwnProperty.call(payload, field.key) && overlong(payload[field.key], field.max))
    .map((field) => field.key);
  return overlongFields.length ? fail(400, `Too long: ${overlongFields.join(', ')}.`, 'too_long') : null;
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
  system_id: string | null;
  system_name_ar: string | null;
  system_name_en: string | null;
  created_at: Date;
  updated_at: Date;
  requirement_count?: string;
  risk_count?: string;
}

/**
 * The market system a brief builds (migration 0063, BR-72) is read by name with the brief, so the
 * screen never shows a bare id. The foreign key keeps it inside the workspace.
 */
const BRIEF_COLUMNS = `b.id, b.workspace_id, b.title, b.problem, b.proposed_solution,
  b.scope_included, b.scope_excluded, b.feasibility_verdict, b.feasibility_notes, b.status,
  b.system_id,
  (select s.name_ar from crm.market_systems s where s.workspace_id = b.workspace_id and s.id = b.system_id) as system_name_ar,
  (select s.name_en from crm.market_systems s where s.workspace_id = b.workspace_id and s.id = b.system_id) as system_name_en,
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
    system: row.system_id
      ? { id: row.system_id, nameAr: row.system_name_ar ?? '', nameEn: row.system_name_en ?? '' }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    requirementCount: row.requirement_count === undefined ? undefined : Number(row.requirement_count),
    riskCount: row.risk_count === undefined ? undefined : Number(row.risk_count),
  };
}


/** How many versions one brief read returns, newest first. The response says when there are more. */
export const VERSION_LIMIT = 100;

const records = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value) ? value.map(asRecord).filter((item) => typeof item.id === 'string') : [];
const stored = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * The saved copy of a brief, as the API returns it.
 *
 * The column holds the rows as they were on the day of the capture, so a snapshot can be older than
 * a column or a list the screen now reads. Every field is filled in here, and row internals such as
 * the workspace id stay out. A snapshot with no brief in it cannot be compared and comes back null.
 */
export function toVersionSnapshot(value: unknown) {
  const raw = asRecord(value);
  const brief = asRecord(raw.brief);
  if (typeof brief.title !== 'string') return null;
  const blueprint = asRecord(raw.blueprint);
  return {
    brief: {
      title: brief.title,
      problem: stored(brief.problem),
      proposedSolution: stored(brief.proposed_solution),
      scopeIncluded: stored(brief.scope_included),
      scopeExcluded: stored(brief.scope_excluded),
      feasibilityVerdict: stored(brief.feasibility_verdict),
      feasibilityNotes: stored(brief.feasibility_notes),
      status: stored(brief.status),
    },
    requirements: records(raw.requirements).map((r) => ({
      id: stored(r.id), statement: stored(r.statement), kind: stored(r.kind), priority: stored(r.priority),
    })),
    risks: records(raw.risks).map((r) => ({
      id: stored(r.id), description: stored(r.description), severity: stored(r.severity), mitigation: stored(r.mitigation),
    })),
    features: records(raw.features).map((f) => ({
      id: stored(f.id), title: stored(f.title), description: stored(f.description), priority: stored(f.priority), status: stored(f.status),
    })),
    blueprint: typeof blueprint.id === 'string' ? { summary: stored(blueprint.summary), status: stored(blueprint.status) } : null,
    steps: records(raw.steps).map((step) => ({
      id: stored(step.id),
      name: stored(step.name),
      detail: stored(step.detail),
      featureId: typeof step.feature_id === 'string' ? step.feature_id : null,
      estimateDays: typeof step.estimate_days === 'number' ? step.estimate_days : null,
    })),
  };
}

export async function solutionBriefsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['b.workspace_id = $1'];
  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    if (!(BRIEF_STATUSES as readonly string[]).includes(status)) {
      return fail(400, 'Unsupported brief status.', 'invalid_status');
    }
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
  const [requirements, risks, versions] = await Promise.all([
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
    pool.query<{ id: string; version_no: number; kind: string; label: string; snapshot: unknown; created_at: Date }>(
      `select id, version_no, kind, label, snapshot, created_at from crm.solution_brief_versions
        where workspace_id = $1 and brief_id = $2 order by version_no desc limit $3`,
      [user.uid, id, VERSION_LIMIT + 1],
    ),
  ]);
  return {
    status: 200,
    body: {
      brief: toBrief(row),
      versions: versions.rows.slice(0, VERSION_LIMIT).map((v) => ({
        id: v.id, versionNo: v.version_no, kind: v.kind, label: v.label, snapshot: toVersionSnapshot(v.snapshot), createdAt: v.created_at,
      })),
      versionLimit: VERSION_LIMIT,
      hasOlderVersions: versions.rows.length > VERSION_LIMIT,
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
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  if (payload.captureVersion !== undefined) return captureSolutionVersion(user, asRecord(payload.captureVersion));
  const requestedId = text(payload.id, 80);

  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const title = has('title') ? text(payload.title, 200) : '';
  if (!requestedId && !title) return fail(400, 'A title is required.', 'title_required');

  if (has('status') && !(BRIEF_STATUSES as readonly string[]).includes(text(payload.status, 20))) {
    return fail(400, 'Unsupported brief status.', 'invalid_status');
  }
  if (has('feasibilityVerdict') && !(FEASIBILITY_VERDICTS as readonly string[]).includes(text(payload.feasibilityVerdict, 40))) {
    return fail(400, 'Unsupported feasibility verdict.', 'invalid_feasibility_verdict');
  }

  // A value longer than its column is refused, not shortened: the check constraint would answer
  // with a 500 and a constraint name, and a truncation answers 200 with words the author never
  // wrote. This covers the create path below as well as the update.
  const tooLong = tooLongFailure(payload, BRIEF_TEXT_FIELDS);
  if (tooLong) return tooLong;

  // The market system the brief builds (BR-72): present means set, empty or null means none. One of
  // another workspace is refused in words here, before the foreign key would answer with a 500.
  const systemId = has('systemId') ? text(payload.systemId, 80) || null : undefined;
  if (systemId) {
    const known = await pool.query('select 1 from crm.market_systems where workspace_id = $1 and id = $2', [user.uid, systemId]);
    if (!known.rowCount) return fail(400, 'That system is not in this workspace.', 'bad_system');
  }

  // Update only the fields present in this request. Avoid read-then-write snapshots:
  // concurrent partial updates to different fields must not overwrite one another.
  if (requestedId) {
    const values: unknown[] = [requestedId, user.uid];
    const assignments: string[] = [];
    const fields = BRIEF_TEXT_FIELDS;
    // The check constraint refuses an empty title with a 500 and a constraint name; refuse it
    // here instead, in the API's own words. Only an explicit empty value is refused - an absent
    // title leaves the stored one alone, which is the point of a partial update.
    if (has('title') && !text(payload.title, 200)) {
      return fail(400, 'A title is required.', 'title_required');
    }
    for (const field of fields) {
      if (!has(field.key)) continue;
      values.push(text(payload[field.key], field.max));
      assignments.push(`${field.column} = $${values.length}`);
    }
    if (systemId !== undefined) {
      values.push(systemId);
      assignments.push(`system_id = $${values.length}`);
    }
    if (assignments.length === 0) return fail(400, 'No brief fields were supplied.', 'no_fields');
    assignments.push('updated_at = now()');
    const updated = await pool.query<BriefRow>(
      `update crm.solution_briefs b
          set ${assignments.join(', ')}
        where b.id = $1 and b.workspace_id = $2
        returning ${BRIEF_COLUMNS}`,
      values,
    );
    if (!updated.rows[0]) return fail(404, 'No such brief.', 'not_found');
    return { status: 200, body: { brief: toBrief(updated.rows[0]) } };
  }

  const brief = await insertSolutionBrief(pool, user, {
    title, problem: text(payload.problem, 4000), proposedSolution: text(payload.proposedSolution, 4000),
    scopeIncluded: text(payload.scopeIncluded, 4000), scopeExcluded: text(payload.scopeExcluded, 4000),
    feasibilityVerdict: has('feasibilityVerdict') ? text(payload.feasibilityVerdict, 40) : 'unknown',
    feasibilityNotes: text(payload.feasibilityNotes, 4000),
    status: has('status') ? text(payload.status, 20) : 'draft', systemId: systemId ?? null,
  });
  return { status: 200, body: { brief } };
}

/** Shared insertion path for a validated brief, including transactional handoffs. */
export async function insertSolutionBrief(
  db: Pool | PoolClient,
  user: AuthUser,
  fields: {
    title: string; problem?: string; proposedSolution?: string; scopeIncluded?: string;
    scopeExcluded?: string; feasibilityVerdict?: string; feasibilityNotes?: string;
    status?: string; systemId?: string | null;
  },
) {
  const result = await db.query<BriefRow>(
    `insert into crm.solution_briefs as b
       (id, workspace_id, title, problem, proposed_solution, scope_included, scope_excluded,
        feasibility_verdict, feasibility_notes, status, created_by_uid, system_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $2, $11)
     returning ${BRIEF_COLUMNS}`,
    [randomUUID(), user.uid, fields.title, fields.problem ?? '', fields.proposedSolution ?? '',
      fields.scopeIncluded ?? '', fields.scopeExcluded ?? '', fields.feasibilityVerdict ?? 'unknown',
      fields.feasibilityNotes ?? '', fields.status ?? 'draft', fields.systemId ?? null],
  );
  return toBrief(result.rows[0]);
}

export async function solutionRequirementSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const statement = text(payload.statement, 500);
  if (!statement) return fail(400, 'A requirement statement is required.', 'statement_required');
  const tooLong = tooLongFailure(payload, [{ key: 'statement', max: 500 }]);
  if (tooLong) return tooLong;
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
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const description = text(payload.description, 500);
  if (!description) return fail(400, 'A risk description is required.', 'description_required');
  const tooLong = tooLongFailure(payload, [
    { key: 'description', max: 500 },
    { key: 'mitigation', max: 1000 },
  ]);
  if (tooLong) return tooLong;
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

/**
 * Editing and removing a requirement and a risk.
 *
 * 0040 gives both tables no `deleted_at`, so a removal is a delete. A soft delete would be a column
 * the schema does not have, and a flag invented in the API would leave every reader - this file,
 * the brief's counts, the journey test - to remember it. The row goes, and the delete is what the
 * schema supports.
 *
 * An update is partial, like the brief's: a field the request does not carry keeps its stored value,
 * so two people editing different fields of one requirement cannot overwrite each other. Unlike the
 * save actions, an unknown kind, priority or severity is refused here rather than replaced by the
 * default: the reader is changing a value that already exists, and a silent fallback would rewrite
 * their row to something they did not choose.
 */
function refusedEnum(value: unknown, allowed: readonly string[], field: string): DbApiResult | null {
  const candidate = text(value, 40);
  return (allowed as readonly string[]).includes(candidate)
    ? null
    : fail(400, `Unsupported ${field.replace('_', ' ')}.`, `invalid_${field}`);
}

function toRequirement(row: { id: string; kind: string; statement: string; priority: string; created_at: Date }) {
  return {
    id: row.id,
    kind: row.kind,
    statement: row.statement,
    priority: row.priority,
    createdAt: row.created_at,
  };
}

function toRisk(row: { id: string; description: string; severity: string; mitigation: string; created_at: Date }) {
  return {
    id: row.id,
    description: row.description,
    severity: row.severity,
    mitigation: row.mitigation,
    createdAt: row.created_at,
  };
}

export async function solutionRequirementUpdate(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which requirement?', 'no_id');
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const tooLong = tooLongFailure(payload, [{ key: 'statement', max: 500 }]);
  if (tooLong) return tooLong;
  if (has('statement') && !text(payload.statement, 500)) {
    return fail(400, 'A requirement statement is required.', 'statement_required');
  }
  if (has('kind')) {
    const refused = refusedEnum(payload.kind, REQUIREMENT_KINDS, 'kind');
    if (refused) return refused;
  }
  if (has('priority')) {
    const refused = refusedEnum(payload.priority, REQUIREMENT_PRIORITIES, 'priority');
    if (refused) return refused;
  }
  const values: unknown[] = [id, user.uid];
  const assignments: string[] = [];
  if (has('statement')) {
    values.push(text(payload.statement, 500));
    assignments.push(`statement = $${values.length}`);
  }
  if (has('kind')) {
    values.push(text(payload.kind, 40));
    assignments.push(`kind = $${values.length}`);
  }
  if (has('priority')) {
    values.push(text(payload.priority, 40));
    assignments.push(`priority = $${values.length}`);
  }
  if (!assignments.length) return fail(400, 'No requirement fields were supplied.', 'no_fields');
  const updated = await getDbPool().query<{
    id: string;
    kind: string;
    statement: string;
    priority: string;
    created_at: Date;
  }>(
    `update crm.solution_requirements
        set ${assignments.join(', ')}
      where id = $1 and workspace_id = $2
      returning id, kind, statement, priority, created_at`,
    values,
  );
  const row = updated.rows[0];
  if (!row) return fail(404, 'No such requirement.', 'not_found');
  return { status: 200, body: { requirement: toRequirement(row) } };
}

export async function solutionRequirementDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which requirement?', 'no_id');
  const removed = await getDbPool().query<{ id: string }>(
    'delete from crm.solution_requirements where id = $1 and workspace_id = $2 returning id',
    [id, user.uid],
  );
  if (!removed.rows[0]) return fail(404, 'No such requirement.', 'not_found');
  return { status: 200, body: { deleted: removed.rows[0].id } };
}

export async function solutionRiskUpdate(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which risk?', 'no_id');
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const tooLong = tooLongFailure(payload, [
    { key: 'description', max: 500 },
    { key: 'mitigation', max: 1000 },
  ]);
  if (tooLong) return tooLong;
  if (has('description') && !text(payload.description, 500)) {
    return fail(400, 'A risk description is required.', 'description_required');
  }
  if (has('severity')) {
    const refused = refusedEnum(payload.severity, RISK_SEVERITIES, 'severity');
    if (refused) return refused;
  }
  const values: unknown[] = [id, user.uid];
  const assignments: string[] = [];
  if (has('description')) {
    values.push(text(payload.description, 500));
    assignments.push(`description = $${values.length}`);
  }
  if (has('severity')) {
    values.push(text(payload.severity, 40));
    assignments.push(`severity = $${values.length}`);
  }
  if (has('mitigation')) {
    values.push(text(payload.mitigation, 1000));
    assignments.push(`mitigation = $${values.length}`);
  }
  if (!assignments.length) return fail(400, 'No risk fields were supplied.', 'no_fields');
  const updated = await getDbPool().query<{
    id: string;
    description: string;
    severity: string;
    mitigation: string;
    created_at: Date;
  }>(
    `update crm.solution_risks
        set ${assignments.join(', ')}
      where id = $1 and workspace_id = $2
      returning id, description, severity, mitigation, created_at`,
    values,
  );
  const row = updated.rows[0];
  if (!row) return fail(404, 'No such risk.', 'not_found');
  return { status: 200, body: { risk: toRisk(row) } };
}

export async function solutionRiskDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which risk?', 'no_id');
  const removed = await getDbPool().query<{ id: string }>(
    'delete from crm.solution_risks where id = $1 and workspace_id = $2 returning id',
    [id, user.uid],
  );
  if (!removed.rows[0]) return fail(404, 'No such risk.', 'not_found');
  return { status: 200, body: { deleted: removed.rows[0].id } };
}

/** Capture the saved brief and its related records as an immutable comparison point. */
async function captureSolutionVersion(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const briefId = text(input.briefId, 80);
  const label = text(input.label, 200);
  const kind = text(input.kind, 20);
  const tooLong = tooLongFailure(input, [{ key: 'label', max: 200 }]);
  if (tooLong) return tooLong;
  if (!briefId || !label || !['version', 'alternative'].includes(kind)) {
    return fail(400, 'A brief, label and version or alternative kind are required.', 'invalid_version');
  }
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const brief = await client.query('select 1 from crm.solution_briefs where workspace_id = $1 and id = $2 for update', [user.uid, briefId]);
    if (!brief.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such brief.', 'not_found');
    }
    const result = await client.query<{ id: string; version_no: number }>(
      `insert into crm.solution_brief_versions
         (id, workspace_id, brief_id, version_no, kind, label, snapshot, created_by_uid)
       select $3, $1, $2,
         (select coalesce(max(version_no), 0) + 1 from crm.solution_brief_versions where workspace_id = $1 and brief_id = $2),
         $4, $5, jsonb_build_object(
           'brief', (select to_jsonb(b) from crm.solution_briefs b where b.workspace_id = $1 and b.id = $2),
           'requirements', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at, r.id), '[]'::jsonb)
             from crm.solution_requirements r where r.workspace_id = $1 and r.brief_id = $2),
           'risks', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at, r.id), '[]'::jsonb)
             from crm.solution_risks r where r.workspace_id = $1 and r.brief_id = $2),
           'features', (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at, f.id), '[]'::jsonb)
             from crm.solution_features f where f.workspace_id = $1 and f.brief_id = $2),
           'blueprint', (select to_jsonb(p) from crm.solution_blueprints p where p.workspace_id = $1 and p.brief_id = $2),
           'steps', (select coalesce(jsonb_agg(to_jsonb(s) order by s.position), '[]'::jsonb)
             from crm.solution_blueprint_steps s where s.workspace_id = $1 and s.brief_id = $2)
         ), $1
       returning id, version_no`,
      [user.uid, briefId, randomUUID(), kind, label],
    );
    const saved = result.rows[0];
    await client.query(
      `insert into crm.audit_logs (id, workspace_id, actor_type, actor_label, action, entity, entity_id, new_values, changed_fields)
       values ($1, $2, 'user', $3, 'solution_brief_version_create', 'solution_brief_version', $4, $5::jsonb, array['label','kind','version_no'])`,
      [randomUUID(), user.uid, user.email ?? user.uid, saved.id, JSON.stringify({ label, kind, version_no: saved.version_no })],
    );
    await client.query('commit');
    return { status: 200, body: { version: { id: saved.id, versionNo: saved.version_no } } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
