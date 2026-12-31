/**
 * Solution Studio: the features of a solution, and the delivery blueprint that plans them.
 *
 * docs/architecture/general-plan.md defines Application 03 as Solution Design, and 0040 built the
 * brief, its requirements and its risks. This module adds the two capabilities the owner's decision
 * 11 leaves to be added as they are needed: a feature of the brief, and one delivery blueprint per
 * brief with its ordered steps. Migration 0047 creates the three tables it writes.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified Firebase token and never from the request body.
 *
 * Every mutation carries its own audit row in the same statement as the write: the write is a
 * data-modifying CTE and the audit insert reads the row it returned, so the two commit together or
 * not at all. The shape of the audit row - actor_type 'user', the actor's label, action, entity,
 * entity_id, previous_values, new_values, changed_fields - is the one `recordGenericLifecycleAudit`
 * in db.ts writes for the generic path. The four solution requirement and risk actions delete a row
 * and record nothing; that is the defect this module must not repeat.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { HOSPITALITY_BLUEPRINTS, isHospitalityBlueprintKey } from '../../packages/contracts/src/hospitality-blueprints.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const FEATURE_PRIORITIES = ['must', 'should', 'could', 'wont'] as const;
export const FEATURE_STATUSES = ['proposed', 'accepted', 'deferred', 'dropped'] as const;
export const BLUEPRINT_STATUSES = ['draft', 'ready', 'handed_off', 'archived'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** True when a supplied string is longer than the column allows. Refused, never silently shortened. */
export function overlong(value: unknown, max: number): boolean {
  return typeof value === 'string' && value.trim().length > max;
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

function tooLongFailure(
  payload: Record<string, unknown>,
  fields: ReadonlyArray<readonly [key: string, max: number]>,
): DbApiResult | null {
  const overlongFields = fields.filter(([key, max]) => key in payload && overlong(payload[key], max)).map(([key]) => key);
  return overlongFields.length ? fail(400, `Too long: ${overlongFields.join(', ')}.`, 'too_long') : null;
}

/** One of `allowed`, or the fallback when the payload did not name one. Pure, so it is tested. */
export function oneOf<T extends readonly string[]>(value: unknown, allowed: T, fallback: T[number]): T[number] {
  const candidate = text(value, 40);
  return (allowed as readonly string[]).includes(candidate) ? (candidate as T[number]) : fallback;
}

/** A positive whole number of days, or null. A value that is not one is refused by the caller. */
export function estimateDaysOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2147483647 ? parsed : null;
}

function parsePosition(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 2147483647 ? parsed : null;
}

/** The columns a feature row reads back, so the API's answer and the audit's `new_values` agree. */
const FEATURE_COLUMNS = `id, workspace_id, brief_id, title, description, priority, status, created_at, updated_at`;
const BLUEPRINT_COLUMNS = `id, workspace_id, brief_id, summary, status, handoff_project_id, created_at, updated_at`;
const STEP_COLUMNS = `id, workspace_id, brief_id, blueprint_id, feature_id, name, detail, position,
  estimate_days, created_at, updated_at`;

interface FeatureRow {
  id: string;
  workspace_id: string;
  brief_id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  created_at: Date;
  updated_at: Date;
}

interface BlueprintRow {
  id: string;
  workspace_id: string;
  brief_id: string;
  summary: string;
  status: string;
  handoff_project_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface StepRow {
  id: string;
  workspace_id: string;
  brief_id: string;
  blueprint_id: string;
  feature_id: string | null;
  name: string;
  detail: string;
  position: number;
  estimate_days: number | null;
  created_at: Date;
  updated_at: Date;
}

function toFeature(row: FeatureRow) {
  return {
    id: row.id,
    briefId: row.brief_id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toBlueprint(row: BlueprintRow) {
  return {
    id: row.id,
    briefId: row.brief_id,
    summary: row.summary,
    status: row.status,
    handoffProjectId: row.handoff_project_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toStep(row: StepRow) {
  return {
    id: row.id,
    blueprintId: row.blueprint_id,
    featureId: row.feature_id,
    name: row.name,
    detail: row.detail,
    position: row.position,
    estimateDays: row.estimate_days,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The audit row every mutation writes, in the same statement as the mutation itself. */
function auditValues(user: AuthUser, action: string, entity: string) {
  return { id: randomUUID(), label: user.email ?? user.uid, action, entity };
}

export async function solutionFeaturesPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['f.workspace_id = $1'];
  const briefId = text(payload.briefId, 80);
  if (briefId) {
    params.push(briefId);
    clauses.push(`f.brief_id = $${params.length}`);
  }
  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    if (!(FEATURE_STATUSES as readonly string[]).includes(status)) {
      return fail(400, 'Unsupported feature status.', 'invalid_status');
    }
    params.push(status);
    clauses.push(`f.status = $${params.length}`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 100, 1), 200);
  params.push(limit);
  const rows = await getDbPool().query<FeatureRow>(
    `select f.id, f.workspace_id, f.brief_id, f.title, f.description, f.priority, f.status,
            f.created_at, f.updated_at
       from crm.solution_features f
      where ${clauses.join(' and ')}
      order by f.created_at, f.id
      limit $${params.length}`,
    params,
  );
  return { status: 200, body: { features: rows.rows.map(toFeature) } };
}

export async function solutionFeatureSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const tooLong = tooLongFailure(payload, [
    ['title', 200],
    ['description', 4000],
  ]);
  if (tooLong) return tooLong;
  if (has('priority') && !(FEATURE_PRIORITIES as readonly string[]).includes(text(payload.priority, 40))) {
    return fail(400, 'Unsupported feature priority.', 'invalid_priority');
  }
  if (has('status') && !(FEATURE_STATUSES as readonly string[]).includes(text(payload.status, 40))) {
    return fail(400, 'Unsupported feature status.', 'invalid_status');
  }
  const pool = getDbPool();
  const id = text(payload.id, 80);
  const audit = auditValues(user, 'solution_feature_update', 'solution_feature');

  if (id) {
    if (has('title') && !text(payload.title, 200)) return fail(400, 'A feature title is required.', 'title_required');
    const values: unknown[] = [id, user.uid];
    const assignments: string[] = [];
    for (const [key, column, max] of [
      ['title', 'title', 200],
      ['description', 'description', 4000],
      ['priority', 'priority', 40],
      ['status', 'status', 40],
    ] as const) {
      if (!has(key)) continue;
      values.push(text(payload[key], max));
      assignments.push(`${column} = $${values.length}`);
    }
    if (!assignments.length) return fail(400, 'No feature fields were supplied.', 'no_fields');
    assignments.push('updated_at = now()');
    values.push(audit.id, audit.label);
    const auditId = `$${values.length - 1}`;
    const label = `$${values.length}`;
    const updated = await pool.query<FeatureRow>(
      `with previous as (
         select to_jsonb(f) as doc from crm.solution_features f where f.id = $1 and f.workspace_id = $2
       ), written as (
         update crm.solution_features f set ${assignments.join(', ')}
          where f.id = $1 and f.workspace_id = $2
          returning ${FEATURE_COLUMNS}
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select ${auditId}, w.workspace_id, 'user', ${label}, '${audit.action}', '${audit.entity}', w.id,
                p.doc, to_jsonb(w),
                array(select k from jsonb_object_keys(to_jsonb(w)) k
                       where p.doc -> k is distinct from to_jsonb(w) -> k)
           from written w cross join previous p
       )
       select ${FEATURE_COLUMNS} from written`,
      values,
    );
    if (!updated.rows[0]) return fail(404, 'No such feature.', 'not_found');
    return { status: 200, body: { feature: toFeature(updated.rows[0]) } };
  }

  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const title = text(payload.title, 200);
  if (!title) return fail(400, 'A feature title is required.', 'title_required');
  const brief = await pool.query('select 1 from crm.solution_briefs where id = $1 and workspace_id = $2', [briefId, user.uid]);
  if (!brief.rowCount) return fail(404, 'No such brief.', 'not_found');
  const createAudit = auditValues(user, 'solution_feature_create', 'solution_feature');
  const created = await pool.query<FeatureRow>(
    `with written as (
       insert into crm.solution_features
         (id, workspace_id, brief_id, title, description, priority, status, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $7, $2)
       returning ${FEATURE_COLUMNS}
     ), audited as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $8, w.workspace_id, 'user', $9, '${createAudit.action}', '${createAudit.entity}', w.id,
              null, to_jsonb(w), array(select jsonb_object_keys(to_jsonb(w)))
         from written w
     )
     select ${FEATURE_COLUMNS} from written`,
    [
      randomUUID(),
      user.uid,
      briefId,
      title,
      text(payload.description, 4000),
      oneOf(payload.priority, FEATURE_PRIORITIES, 'should'),
      oneOf(payload.status, FEATURE_STATUSES, 'proposed'),
      createAudit.id,
      createAudit.label,
    ],
  );
  return { status: 200, body: { feature: toFeature(created.rows[0]) } };
}

export async function solutionFeatureDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which feature?', 'no_id');
  const pool = getDbPool();
  // A step that delivers the feature cannot be left pointing at nothing: the composite foreign key
  // refuses the delete, and this check answers with a sentence instead of a constraint name.
  const used = await pool.query(
    'select 1 from crm.solution_blueprint_steps where workspace_id = $1 and feature_id = $2 limit 1',
    [user.uid, id],
  );
  if (used.rowCount) {
    return fail(409, 'This feature is delivered by a blueprint step. Remove the step first.', 'feature_in_use');
  }
  const audit = auditValues(user, 'solution_feature_delete', 'solution_feature');
  const removed = await pool.query<{ id: string }>(
    `with removed as (
       delete from crm.solution_features where id = $1 and workspace_id = $2 returning ${FEATURE_COLUMNS}
     ), audited as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $3, r.workspace_id, 'user', $4, '${audit.action}', '${audit.entity}', r.id,
              to_jsonb(r), null, array(select jsonb_object_keys(to_jsonb(r)))
         from removed r
     )
     select id from removed`,
    [id, user.uid, audit.id, audit.label],
  );
  if (!removed.rows[0]) return fail(404, 'No such feature.', 'not_found');
  return { status: 200, body: { deleted: removed.rows[0].id } };
}

export async function solutionBlueprintGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const briefId = text(payload.briefId, 80);
  if (!id && !briefId) return fail(400, 'Which blueprint, or which brief?', 'no_id');
  const pool = getDbPool();
  const found = await pool.query<BlueprintRow>(
    `select ${BLUEPRINT_COLUMNS} from crm.solution_blueprints
      where workspace_id = $1 and ${id ? 'id = $2' : 'brief_id = $2'}`,
    [user.uid, id || briefId],
  );
  const row = found.rows[0];
  // No blueprint yet is an answer, not an error: a brief is allowed to have none, and the screen
  // asks for one to decide whether to offer "start a blueprint" or the plan itself.
  if (!row) return { status: 200, body: { blueprint: null, steps: [] } };
  const steps = await pool.query<StepRow>(
    `select ${STEP_COLUMNS} from crm.solution_blueprint_steps
      where workspace_id = $1 and blueprint_id = $2 order by position, created_at`,
    [user.uid, row.id],
  );
  return { status: 200, body: { blueprint: toBlueprint(row), steps: steps.rows.map(toStep) } };
}

/** Create a draft blueprint and its steps together. Existing blueprints are never replaced. */
async function createHospitalityBlueprint(user: AuthUser, payload: Record<string, unknown>): Promise<DbApiResult> {
  const key = text(payload.templateKey, 40);
  const briefId = text(payload.briefId, 80);
  const locale = payload.locale;
  if (!isHospitalityBlueprintKey(key) || !briefId || (locale !== 'ar' && locale !== 'en') || payload.id) {
    return fail(400, 'Choose a brief, template and language.', 'invalid_template');
  }
  const template = HOSPITALITY_BLUEPRINTS[key];
  const language = locale === 'ar' ? 1 : 0;
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const brief = await client.query('select 1 from crm.solution_briefs where id = $1 and workspace_id = $2 for update', [briefId, user.uid]);
    if (!brief.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such brief.', 'not_found');
    }
    const existing = await client.query('select 1 from crm.solution_blueprints where brief_id = $1 and workspace_id = $2', [briefId, user.uid]);
    if (existing.rowCount) {
      await client.query('rollback');
      return fail(409, 'This brief already has a delivery blueprint.', 'blueprint_exists');
    }
    const blueprintId = randomUUID();
    const label = user.email ?? user.uid;
    const created = await client.query<BlueprintRow>(
      `with written as (
         insert into crm.solution_blueprints (id, workspace_id, brief_id, summary, status, created_by_uid)
         values ($1, $2, $3, $4, 'draft', $2) returning ${BLUEPRINT_COLUMNS}
       ), audited as (
         insert into crm.audit_logs (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
           previous_values, new_values, changed_fields)
         select $5, w.workspace_id, 'user', $6, 'solution_blueprint_create', 'solution_blueprint', w.id,
           null, to_jsonb(w), array(select jsonb_object_keys(to_jsonb(w))) from written w
       ) select ${BLUEPRINT_COLUMNS} from written`,
      [blueprintId, user.uid, briefId, template.name[language], randomUUID(), label],
    );
    const steps: ReturnType<typeof toStep>[] = [];
    for (const [position, step] of template.steps.entries()) {
      const written = await client.query<StepRow>(
        `with written as (
           insert into crm.solution_blueprint_steps (id, workspace_id, brief_id, blueprint_id, name, detail, position, created_by_uid)
           values ($1, $2, $3, $4, $5, $6, $7, $2) returning ${STEP_COLUMNS}
         ), audited as (
           insert into crm.audit_logs (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
             previous_values, new_values, changed_fields)
           select $8, w.workspace_id, 'user', $9, 'solution_blueprint_step_create', 'solution_blueprint_step', w.id,
             null, to_jsonb(w), array(select jsonb_object_keys(to_jsonb(w))) from written w
         ) select ${STEP_COLUMNS} from written`,
        [randomUUID(), user.uid, briefId, blueprintId, step[language], step[language === 0 ? 2 : 3], position, randomUUID(), label],
      );
      steps.push(toStep(written.rows[0]));
    }
    await client.query('commit');
    return { status: 200, body: { blueprint: toBlueprint(created.rows[0]), steps } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function solutionBlueprintSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  if ('templateKey' in payload) return createHospitalityBlueprint(user, payload);
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const tooLong = tooLongFailure(payload, [['summary', 4000]]);
  if (tooLong) return tooLong;
  if (has('status') && !(BLUEPRINT_STATUSES as readonly string[]).includes(text(payload.status, 40))) {
    return fail(400, 'Unsupported blueprint status.', 'invalid_status');
  }
  const pool = getDbPool();
  const id = text(payload.id, 80);

  const handoffSupplied = has('handoffProjectId');
  const handoffId = handoffSupplied ? text(payload.handoffProjectId, 80) || null : null;
  if (handoffId) {
    const project = await pool.query('select 1 from crm.delivery_projects where id = $1 and workspace_id = $2', [
      handoffId,
      user.uid,
    ]);
    if (!project.rowCount) return fail(400, 'Unknown delivery project for this workspace.', 'bad_project');
  }

  if (id) {
    // The handed-off rule reads the stored row as well as the request: a status change on its own
    // must still leave a project named, and a project cleared on its own must not leave a blueprint
    // claiming it was handed over.
    const stored = await pool.query<{ status: string; handoff_project_id: string | null }>(
      'select status, handoff_project_id from crm.solution_blueprints where id = $1 and workspace_id = $2',
      [id, user.uid],
    );
    const current = stored.rows[0];
    if (!current) return fail(404, 'No such blueprint.', 'not_found');
    const effectiveStatus = has('status') ? text(payload.status, 40) : current.status;
    const effectiveHandoff = handoffSupplied ? handoffId : current.handoff_project_id;
    if (effectiveStatus === 'handed_off' && !effectiveHandoff) {
      return fail(400, 'A blueprint cannot be handed off without a delivery project.', 'handoff_project_required');
    }
    const values: unknown[] = [id, user.uid];
    const assignments: string[] = [];
    for (const [key, column, max] of [
      ['summary', 'summary', 4000],
      ['status', 'status', 40],
    ] as const) {
      if (!has(key)) continue;
      values.push(text(payload[key], max));
      assignments.push(`${column} = $${values.length}`);
    }
    if (handoffSupplied) {
      values.push(handoffId);
      assignments.push(`handoff_project_id = $${values.length}`);
    }
    if (!assignments.length) return fail(400, 'No blueprint fields were supplied.', 'no_fields');
    assignments.push('updated_at = now()');
    const audit = auditValues(user, 'solution_blueprint_update', 'solution_blueprint');
    values.push(audit.id, audit.label);
    const auditId = `$${values.length - 1}`;
    const label = `$${values.length}`;
    const updated = await pool.query<BlueprintRow>(
      `with previous as (
         select to_jsonb(b) as doc from crm.solution_blueprints b where b.id = $1 and b.workspace_id = $2
       ), written as (
         update crm.solution_blueprints b set ${assignments.join(', ')}
          where b.id = $1 and b.workspace_id = $2
          returning ${BLUEPRINT_COLUMNS}
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select ${auditId}, w.workspace_id, 'user', ${label}, '${audit.action}', '${audit.entity}', w.id,
                p.doc, to_jsonb(w),
                array(select k from jsonb_object_keys(to_jsonb(w)) k
                       where p.doc -> k is distinct from to_jsonb(w) -> k)
           from written w cross join previous p
       )
       select ${BLUEPRINT_COLUMNS} from written`,
      values,
    );
    if (!updated.rows[0]) return fail(404, 'No such blueprint.', 'not_found');
    return { status: 200, body: { blueprint: toBlueprint(updated.rows[0]) } };
  }

  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const brief = await pool.query('select 1 from crm.solution_briefs where id = $1 and workspace_id = $2', [briefId, user.uid]);
  if (!brief.rowCount) return fail(404, 'No such brief.', 'not_found');
  // One blueprint per brief is a unique key in 0047; asking for a second one answers in a sentence
  // instead of a constraint name, the way the requirement and risk saves answer for a missing brief.
  const existing = await pool.query('select 1 from crm.solution_blueprints where workspace_id = $1 and brief_id = $2', [
    user.uid,
    briefId,
  ]);
  if (existing.rowCount) {
    return fail(409, 'This brief already has a delivery blueprint.', 'blueprint_exists');
  }
  const status = oneOf(payload.status, BLUEPRINT_STATUSES, 'draft');
  if (status === 'handed_off' && !handoffId) {
    return fail(400, 'A blueprint cannot be handed off without a delivery project.', 'handoff_project_required');
  }
  const audit = auditValues(user, 'solution_blueprint_create', 'solution_blueprint');
  const created = await pool.query<BlueprintRow>(
    `with written as (
       insert into crm.solution_blueprints
         (id, workspace_id, brief_id, summary, status, handoff_project_id, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $2)
       returning ${BLUEPRINT_COLUMNS}
     ), audited as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $7, w.workspace_id, 'user', $8, '${audit.action}', '${audit.entity}', w.id,
              null, to_jsonb(w), array(select jsonb_object_keys(to_jsonb(w)))
         from written w
     )
     select ${BLUEPRINT_COLUMNS} from written`,
    [randomUUID(), user.uid, briefId, text(payload.summary, 4000), status, handoffId, audit.id, audit.label],
  );
  return { status: 200, body: { blueprint: toBlueprint(created.rows[0]) } };
}

export async function solutionBlueprintStepSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const tooLong = tooLongFailure(payload, [
    ['name', 200],
    ['detail', 4000],
  ]);
  if (tooLong) return tooLong;
  const pool = getDbPool();
  const id = text(payload.id, 80);

  if (has('estimateDays') && payload.estimateDays !== null && payload.estimateDays !== undefined && payload.estimateDays !== '' && estimateDaysOrNull(payload.estimateDays) === null) {
    return fail(400, 'Invalid value for estimateDays.', 'invalid_field');
  }

  if (has('swapWithId')) {
    const otherId = text(payload.swapWithId, 80);
    if (!id || !otherId || id === otherId) return fail(400, 'Choose two different steps.', 'invalid_steps');
    const swapped = await pool.query<StepRow>(
      `with locked as materialized (
         select s.* from crm.solution_blueprint_steps s
          where s.workspace_id = $1 and s.id in ($2, $3)
            and s.blueprint_id = (select blueprint_id from crm.solution_blueprint_steps
                                    where workspace_id = $1 and id = $2)
          order by s.id for update
       ), written as (
         update crm.solution_blueprint_steps s
            set position = other.position, updated_at = now()
           from locked own join locked other on own.id <> other.id
          where s.id = own.id and s.workspace_id = $1 and (select count(*) from locked) = 2
          returning s.*
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select gen_random_uuid()::text, w.workspace_id, 'user', $4,
                'solution_blueprint_step_update', 'solution_blueprint_step', w.id,
                to_jsonb(l), to_jsonb(w), array['position', 'updated_at']
           from written w join locked l on l.id = w.id
       )
       select ${STEP_COLUMNS} from written`,
      [user.uid, id, otherId, user.email ?? user.uid],
    );
    if (swapped.rows.length !== 2) return fail(404, 'Both steps must belong to the same blueprint.', 'not_found');
    return { status: 200, body: { steps: swapped.rows.map(toStep) } };
  }

  if (id) {
    const stored = await pool.query<{ brief_id: string }>(
      'select brief_id from crm.solution_blueprint_steps where id = $1 and workspace_id = $2',
      [id, user.uid],
    );
    const current = stored.rows[0];
    if (!current) return fail(404, 'No such step.', 'not_found');
    if (has('name') && !text(payload.name, 200)) return fail(400, 'A step name is required.', 'name_required');
    const values: unknown[] = [id, user.uid];
    const assignments: string[] = [];
    for (const [key, column, max] of [
      ['name', 'name', 200],
      ['detail', 'detail', 4000],
    ] as const) {
      if (!has(key)) continue;
      values.push(text(payload[key], max));
      assignments.push(`${column} = $${values.length}`);
    }
    if (has('position')) {
      const position = parsePosition(payload.position);
      if (position === null) return fail(400, 'Invalid value for position.', 'invalid_field');
      values.push(position);
      assignments.push(`position = $${values.length}`);
    }
    if (has('estimateDays')) {
      values.push(estimateDaysOrNull(payload.estimateDays));
      assignments.push(`estimate_days = $${values.length}`);
    }
    if (has('featureId')) {
      const featureId = text(payload.featureId, 80) || null;
      if (featureId) {
        // The composite key refuses a feature of another brief as well; this answers in a sentence.
        const feature = await pool.query(
          'select 1 from crm.solution_features where id = $1 and workspace_id = $2 and brief_id = $3',
          [featureId, user.uid, current.brief_id],
        );
        if (!feature.rowCount) return fail(400, 'Unknown feature for this brief.', 'bad_feature');
      }
      values.push(featureId);
      assignments.push(`feature_id = $${values.length}`);
    }
    if (!assignments.length) return fail(400, 'No step fields were supplied.', 'no_fields');
    assignments.push('updated_at = now()');
    const audit = auditValues(user, 'solution_blueprint_step_update', 'solution_blueprint_step');
    values.push(audit.id, audit.label);
    const auditId = `$${values.length - 1}`;
    const label = `$${values.length}`;
    const updated = await pool.query<StepRow>(
      `with previous as (
         select to_jsonb(s) as doc from crm.solution_blueprint_steps s where s.id = $1 and s.workspace_id = $2
       ), written as (
         update crm.solution_blueprint_steps s set ${assignments.join(', ')}
          where s.id = $1 and s.workspace_id = $2
          returning ${STEP_COLUMNS}
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select ${auditId}, w.workspace_id, 'user', ${label}, '${audit.action}', '${audit.entity}', w.id,
                p.doc, to_jsonb(w),
                array(select k from jsonb_object_keys(to_jsonb(w)) k
                       where p.doc -> k is distinct from to_jsonb(w) -> k)
           from written w cross join previous p
       )
       select ${STEP_COLUMNS} from written`,
      values,
    );
    if (!updated.rows[0]) return fail(404, 'No such step.', 'not_found');
    return { status: 200, body: { step: toStep(updated.rows[0]) } };
  }

  const blueprintId = text(payload.blueprintId, 80);
  if (!blueprintId) return fail(400, 'Which blueprint?', 'no_blueprint');
  const name = text(payload.name, 200);
  if (!name) return fail(400, 'A step name is required.', 'name_required');
  const blueprint = await pool.query<{ brief_id: string }>(
    'select brief_id from crm.solution_blueprints where id = $1 and workspace_id = $2',
    [blueprintId, user.uid],
  );
  const plan = blueprint.rows[0];
  if (!plan) return fail(404, 'No such blueprint.', 'not_found');
  const featureId = text(payload.featureId, 80) || null;
  if (featureId) {
    const feature = await pool.query(
      'select 1 from crm.solution_features where id = $1 and workspace_id = $2 and brief_id = $3',
      [featureId, user.uid, plan.brief_id],
    );
    if (!feature.rowCount) return fail(400, 'Unknown feature for this brief.', 'bad_feature');
  }
  const suppliedPosition = has('position') ? parsePosition(payload.position) : null;
  if (has('position') && suppliedPosition === null) {
    return fail(400, 'Invalid value for position.', 'invalid_field');
  }
  const audit = auditValues(user, 'solution_blueprint_step_create', 'solution_blueprint_step');
  const client: PoolClient = await pool.connect();
  let row: StepRow;
  try {
    await client.query('begin');
    // The position is allocated under a lock on the blueprint row, the way 0041 allocates a
    // milestone position: reading max(position) and inserting in two statements lets two concurrent
    // adds read the same number, and the unique index in 0047 turns that into a failed write.
    const lock = await client.query(
      'select 1 from crm.solution_blueprints where id = $1 and workspace_id = $2 for update',
      [blueprintId, user.uid],
    );
    if (!lock.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such blueprint.', 'not_found');
    }
    let position = suppliedPosition;
    if (position === null) {
      const next = await client.query<{ position: number }>(
        'select coalesce(max(position), -1) + 1 as position from crm.solution_blueprint_steps where workspace_id = $1 and blueprint_id = $2',
        [user.uid, blueprintId],
      );
      position = next.rows[0]?.position ?? 0;
    }
    const inserted = await client.query<StepRow>(
      `with written as (
         insert into crm.solution_blueprint_steps
           (id, workspace_id, brief_id, blueprint_id, feature_id, name, detail, position, estimate_days, created_by_uid)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $2)
         returning ${STEP_COLUMNS}
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select $10, w.workspace_id, 'user', $11, '${audit.action}', '${audit.entity}', w.id,
                null, to_jsonb(w), array(select jsonb_object_keys(to_jsonb(w)))
           from written w
       )
       select ${STEP_COLUMNS} from written`,
      [
        randomUUID(),
        user.uid,
        plan.brief_id,
        blueprintId,
        featureId,
        name,
        text(payload.detail, 4000),
        position,
        estimateDaysOrNull(payload.estimateDays),
        audit.id,
        audit.label,
      ],
    );
    row = inserted.rows[0];
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  return { status: 200, body: { step: toStep(row) } };
}

export async function solutionBlueprintStepDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which step?', 'no_id');
  const audit = auditValues(user, 'solution_blueprint_step_delete', 'solution_blueprint_step');
  const removed = await getDbPool().query<{ id: string }>(
    `with removed as (
       delete from crm.solution_blueprint_steps where id = $1 and workspace_id = $2 returning ${STEP_COLUMNS}
     ), audited as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $3, r.workspace_id, 'user', $4, '${audit.action}', '${audit.entity}', r.id,
              to_jsonb(r), null, array(select jsonb_object_keys(to_jsonb(r)))
         from removed r
     )
     select id from removed`,
    [id, user.uid, audit.id, audit.label],
  );
  if (!removed.rows[0]) return fail(404, 'No such step.', 'not_found');
  return { status: 200, body: { deleted: removed.rows[0].id } };
}
