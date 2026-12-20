/**
 * Workflow runtime: instances pinned to an immutable template version, their stage runs and an
 * append-only event history.
 *
 * Every transition is one transaction: the instance row is locked, the request's idempotency key is
 * checked, the pure decision core (`workflowMachine.ts`) decides, and the instance, the stage run
 * and the event are written together. A retried request returns the original result; a concurrent
 * one cannot advance the instance twice.
 * See docs/domain/workflow-engine.md.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import {
  decideTransition,
  type StageDefinition,
  type TemplateDefinition,
  type TransitionDecision,
  type TransitionRule,
} from './workflowMachine.js';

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

/**
 * The subject aggregates a workflow may run on, by verified table. A subject type without a
 * canonical table is refused rather than accepted blindly.
 */
const SUBJECT_TABLES: Record<string, { table: string; softDeleted: boolean }> = {
  company: { table: 'companies', softDeleted: true },
  opportunity: { table: 'opportunities', softDeleted: true },
};

interface InstanceRow {
  id: string;
  template_id: string;
  template_version_id: string;
  subject_type: string;
  subject_id: string;
  status: string;
  current_stage_id: string | null;
  correlation_id: string | null;
  started_by: string | null;
  started_at: Date;
  finished_at: Date | null;
  updated_at: Date;
}

function toInstance(row: InstanceRow) {
  return {
    id: row.id,
    templateId: row.template_id,
    templateVersionId: row.template_version_id,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    status: row.status,
    currentStageId: row.current_stage_id,
    correlationId: row.correlation_id,
    startedBy: row.started_by,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

const INSTANCE_COLUMNS = 'id, template_id, template_version_id, subject_type, subject_id, status, current_stage_id, correlation_id, started_by, started_at, finished_at, updated_at';
const INSTANCE_COLUMNS_I = INSTANCE_COLUMNS.split(', ').map((column) => `i.${column}`).join(', ');

async function loadDefinition(client: PoolClient, workspaceId: string, versionId: string): Promise<TemplateDefinition> {
  const [stages, transitions] = await Promise.all([
    client.query<{ id: string; key: string; kind: StageDefinition['kind'] }>(
      'select id, key, kind from crm.workflow_stage_definitions where workspace_id = $1 and version_id = $2',
      [workspaceId, versionId],
    ),
    client.query<{
      name: string;
      from_stage_id: string;
      to_stage_id: string;
      requires_approval: boolean;
      required_fields: string[];
    }>(
      `select name, from_stage_id, to_stage_id, requires_approval, required_fields
         from crm.workflow_transition_rules where workspace_id = $1 and version_id = $2`,
      [workspaceId, versionId],
    ),
  ]);
  return {
    stages: stages.rows.map((stage) => ({ id: stage.id, key: stage.key, kind: stage.kind })),
    transitions: transitions.rows.map(
      (transition): TransitionRule => ({
        name: transition.name,
        from: transition.from_stage_id,
        to: transition.to_stage_id,
        requiresApproval: transition.requires_approval,
        guard: { requiredFields: transition.required_fields ?? [] },
      }),
    ),
  };
}

export async function workflowInstanceStart(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const versionId = text(payload.versionId, 80);
  const subjectType = text(payload.subjectType, 30);
  const subjectId = text(payload.subjectId, 80);
  if (!versionId || !subjectType || !subjectId) {
    return fail(400, 'A version, a subject type and a subject are required.', 'bad_request');
  }
  const subject = SUBJECT_TABLES[subjectType];
  if (!subject) return fail(400, 'That subject type is not supported yet.', 'unsupported_subject');

  const pool = getDbPool();
  const version = await pool.query<{ template_id: string }>(
    `select template_id from crm.workflow_template_versions
      where id = $1 and workspace_id = $2 and status = 'published'`,
    [versionId, user.uid],
  );
  if (!version.rows[0]) return fail(404, 'No published version with that id.', 'version_not_found');

  const stage = await pool.query<{ id: string }>(
    `select id from crm.workflow_stage_definitions
      where workspace_id = $1 and version_id = $2 and kind = 'start' limit 1`,
    [user.uid, versionId],
  );
  if (!stage.rows[0]) return fail(409, 'That version has no start stage.', 'no_start');

  const exists = await pool.query(
    `select 1 from crm.${subject.table} where id = $1 and workspace_id = $2${subject.softDeleted ? ' and is_deleted = false' : ''}`,
    [subjectId, user.uid],
  );
  if (!exists.rowCount) return fail(404, 'No such subject in this workspace.', 'subject_not_found');

  const instanceId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `insert into crm.workflow_instances
         (id, workspace_id, template_id, template_version_id, subject_type, subject_id,
          current_stage_id, correlation_id, started_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        instanceId,
        user.uid,
        version.rows[0].template_id,
        versionId,
        subjectType,
        subjectId,
        stage.rows[0].id,
        text(payload.correlationId, 120) || null,
        user.email ?? user.uid,
      ],
    );
    const runId = randomUUID();
    await client.query(
      `insert into crm.workflow_stage_runs (id, workspace_id, instance_id, stage_id)
       values ($1, $2, $3, $4)`,
      [runId, user.uid, instanceId, stage.rows[0].id],
    );
    await client.query(
      `insert into crm.workflow_events
         (id, workspace_id, instance_id, stage_run_id, type, actor_label, payload, sequence)
       values ($1, $2, $3, $4, 'started', $5, $6::jsonb, 1)`,
      [randomUUID(), user.uid, instanceId, runId, user.email ?? user.uid, JSON.stringify({ versionId, subjectType, subjectId })],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') {
      return fail(409, 'A workflow of this template is already running for that subject.', 'already_running');
    }
    throw error;
  } finally {
    client.release();
  }
  return workflowInstanceGet(user, { id: instanceId });
}

export async function workflowInstanceGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which instance?', 'no_id');
  const pool = getDbPool();
  const instance = await pool.query<InstanceRow & { template_name: string; version_number: number }>(
    `select ${INSTANCE_COLUMNS_I}, t.name as template_name, v.version_number
       from crm.workflow_instances i
       join crm.workflow_templates t on t.id = i.template_id and t.workspace_id = i.workspace_id
       join crm.workflow_template_versions v on v.id = i.template_version_id and v.workspace_id = i.workspace_id
      where i.id = $1 and i.workspace_id = $2`,
    [id, user.uid],
  );
  const row = instance.rows[0];
  if (!row) return fail(404, 'No such workflow instance.', 'not_found');

  const [runs, events, stage] = await Promise.all([
    pool.query(
      `select id, stage_id, status, entered_at, exited_at, outcome
         from crm.workflow_stage_runs where workspace_id = $1 and instance_id = $2
        order by entered_at, id`,
      [user.uid, id],
    ),
    pool.query(
      `select id, type, actor_label, payload, sequence, occurred_at
         from crm.workflow_events where workspace_id = $1 and instance_id = $2
        order by sequence`,
      [user.uid, id],
    ),
    row.current_stage_id
      ? pool.query<{ key: string; name: string; kind: string }>(
          'select key, name, kind from crm.workflow_stage_definitions where workspace_id = $1 and id = $2',
          [user.uid, row.current_stage_id],
        )
      : Promise.resolve({ rows: [] as Array<{ key: string; name: string; kind: string }> }),
  ]);

  return {
    status: 200,
    body: {
      instance: { ...toInstance(row), templateName: row.template_name, versionNumber: row.version_number },
      currentStage: stage.rows[0] ?? null,
      stageRuns: runs.rows.map((run) => ({
        id: run.id,
        stageId: run.stage_id,
        status: run.status,
        enteredAt: run.entered_at,
        exitedAt: run.exited_at,
        outcome: run.outcome,
      })),
      events: events.rows.map((event) => ({
        id: event.id,
        type: event.type,
        actorLabel: event.actor_label,
        payload: event.payload,
        sequence: Number(event.sequence),
        occurredAt: event.occurred_at,
      })),
    },
  };
}

export async function workflowInstancesPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['i.workspace_id = $1'];
  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`i.status = $${params.length}`);
  }
  const subjectType = text(payload.subjectType, 30);
  if (subjectType) {
    params.push(subjectType);
    clauses.push(`i.subject_type = $${params.length}`);
  }
  const subjectId = text(payload.subjectId, 80);
  if (subjectId) {
    params.push(subjectId);
    clauses.push(`i.subject_id = $${params.length}`);
  }
  const cursor = asRecord(payload.cursor);
  const cursorId = text(cursor.id, 80);
  const cursorAt = text(cursor.updatedAt, 40);
  if (cursorId && cursorAt) {
    params.push(cursorAt, cursorId);
    clauses.push(`(i.updated_at, i.id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 30, 1), 100);
  params.push(limit + 1);
  const rows = (
    await getDbPool().query<
      InstanceRow & {
        template_name: string;
        version_number: number;
        stage_key: string | null;
        stage_name: string | null;
      }
    >(
      `select ${INSTANCE_COLUMNS_I}, t.name as template_name, v.version_number,
              s.key as stage_key, s.name as stage_name
         from crm.workflow_instances i
         join crm.workflow_templates t on t.id = i.template_id and t.workspace_id = i.workspace_id
         join crm.workflow_template_versions v on v.id = i.template_version_id and v.workspace_id = i.workspace_id
         left join crm.workflow_stage_definitions s on s.id = i.current_stage_id and s.workspace_id = i.workspace_id
        where ${clauses.join(' and ')}
        order by i.updated_at desc, i.id desc
        limit $${params.length}`,
      params,
    )
  ).rows;
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    status: 200,
    body: {
      instances: page.map((row) => ({
        ...toInstance(row),
        templateName: row.template_name,
        versionNumber: row.version_number,
        stageKey: row.stage_key,
        stageName: row.stage_name,
      })),
      hasMore,
      nextCursor: hasMore && last ? { updatedAt: last.updated_at, id: last.id } : null,
    },
  };
}

export async function workflowTransition(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const instanceId = text(payload.id, 80);
  const transitionName = text(payload.transition, 64);
  const idempotencyKey = text(payload.idempotencyKey, 120);
  if (!instanceId || !transitionName) return fail(400, 'An instance and a transition are required.', 'bad_request');
  if (!idempotencyKey) return fail(400, 'An idempotency key is required.', 'no_idempotency_key');
  const fields = asRecord(payload.fields);

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const instance = await client.query<InstanceRow>(
      `select ${INSTANCE_COLUMNS} from crm.workflow_instances
        where id = $1 and workspace_id = $2 for update`,
      [instanceId, user.uid],
    );
    const row = instance.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such workflow instance.', 'not_found');
    }

    // A retry is answered from history even if it already completed the workflow.
    const previous = await client.query<{ type: string; payload: Record<string, unknown> }>(
      `select type, payload from crm.workflow_events
        where instance_id = $1 and idempotency_key = $2`,
      [instanceId, idempotencyKey],
    );
    if (previous.rows[0]) {
      await client.query('rollback');
      const recorded = previous.rows[0];
      return {
        status: 200,
        body: { replayed: true, type: recorded.type, to: recorded.payload.to ?? null, completed: recorded.type === 'completed' },
      };
    }

    if (row.status !== 'running' || !row.current_stage_id) {
      await client.query('rollback');
      return fail(409, `This workflow is ${row.status}.`, 'not_running');
    }

    const active = await client.query<{ id: string }>(
      `select id from crm.workflow_stage_runs
        where instance_id = $1 and workspace_id = $2 and status = 'active' for update`,
      [instanceId, user.uid],
    );
    const stageRunId = active.rows[0]?.id;
    if (!stageRunId) {
      await client.query('rollback');
      return fail(409, 'The workflow has no active stage.', 'no_active_stage');
    }
    // An approval is evidence from the approvals table, never the request payload.
    const decisions = await client.query<{ decision: string }>(
      `select decision from crm.workflow_approvals where workspace_id = $1 and stage_run_id = $2`,
      [user.uid, stageRunId],
    );
    const approval = decisions.rows.some((entry) => entry.decision === 'approved')
      ? 'approved'
      : decisions.rows.some((entry) => entry.decision === 'rejected')
        ? 'rejected'
        : undefined;

    const definition = await loadDefinition(client, user.uid, row.template_version_id);
    const decision: TransitionDecision = decideTransition(definition, row.current_stage_id, transitionName, {
      fields,
      approval,
    });
    if (!decision.ok) {
      await client.query('rollback');
      const status = decision.code === 'missing_fields' ? 400 : 409;
      return { status, body: { code: decision.code, error: decision.error, missing: decision.missing } };
    }

    const target = definition.stages.find((stage) => stage.id === decision.to);
    const completed = target?.kind === 'terminal';
    const advanced = await client.query(
      `update crm.workflow_instances
          set current_stage_id = $3,
              status = $4,
              finished_at = case when $4 = 'completed' then now() else finished_at end,
              updated_at = now()
        where id = $1 and workspace_id = $2 and current_stage_id = $5 and status = 'running'`,
      [instanceId, user.uid, decision.to, completed ? 'completed' : 'running', row.current_stage_id],
    );
    if (!advanced.rowCount) {
      await client.query('rollback');
      return fail(409, 'The workflow changed while the transition was being applied.', 'conflict');
    }
    await client.query(
      `update crm.workflow_stage_runs set status = 'completed', exited_at = now(), outcome = $3
        where id = $1 and workspace_id = $2 and status = 'active'`,
      [stageRunId, user.uid, transitionName],
    );
    if (!completed) {
      await client.query(
        `insert into crm.workflow_stage_runs (id, workspace_id, instance_id, stage_id)
         values ($1, $2, $3, $4)`,
        [randomUUID(), user.uid, instanceId, decision.to],
      );
    }
    const sequence = await client.query<{ next: string }>(
      `select coalesce(max(sequence), 0) + 1 as next from crm.workflow_events where instance_id = $1`,
      [instanceId],
    );
    await client.query(
      `insert into crm.workflow_events
         (id, workspace_id, instance_id, type, actor_label, payload, idempotency_key, sequence)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [
        randomUUID(),
        user.uid,
        instanceId,
        completed ? 'completed' : 'transitioned',
        user.email ?? user.uid,
        JSON.stringify({ transition: transitionName, from: row.current_stage_id, to: decision.to, approval }),
        idempotencyKey,
        Number(sequence.rows[0].next),
      ],
    );
    await client.query('commit');
    return { status: 200, body: { replayed: false, to: decision.to, completed } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') {
      return { status: 200, body: { replayed: true } };
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Record this approver's decision on the active stage run. The transition reads it back from the
 * table, so a caller cannot claim an approval it never recorded.
 */
export async function workflowApprove(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const instanceId = text(payload.id, 80);
  const decision = payload.decision === 'approved' || payload.decision === 'rejected' ? payload.decision : '';
  const reason = text(payload.reason, 2000) || null;
  if (!instanceId || !decision) return fail(400, 'An instance and a decision are required.', 'bad_request');

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const instance = await client.query<{ status: string }>(
      `select status from crm.workflow_instances where id = $1 and workspace_id = $2 for update`,
      [instanceId, user.uid],
    );
    if (!instance.rows[0]) {
      await client.query('rollback');
      return fail(404, 'No such workflow instance.', 'not_found');
    }
    if (instance.rows[0].status !== 'running') {
      await client.query('rollback');
      return fail(409, `This workflow is ${instance.rows[0].status}.`, 'not_running');
    }
    const run = await client.query<{ id: string; kind: string }>(
      `select r.id, s.kind
         from crm.workflow_stage_runs r
         join crm.workflow_stage_definitions s on s.id = r.stage_id and s.workspace_id = r.workspace_id
        where r.instance_id = $1 and r.workspace_id = $2 and r.status = 'active'
        for update of r`,
      [instanceId, user.uid],
    );
    const active = run.rows[0];
    if (!active) {
      await client.query('rollback');
      return fail(409, 'The workflow has no active stage.', 'no_active_stage');
    }
    if (active.kind !== 'approval') {
      await client.query('rollback');
      return fail(409, 'The active stage is not an approval stage.', 'not_approval_stage');
    }

    await client.query(
      `insert into crm.workflow_approvals (id, workspace_id, stage_run_id, approver_id, decision, reason)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (stage_run_id, approver_id) do update
         set decision = excluded.decision, reason = excluded.reason, decided_at = now()
         where crm.workflow_approvals.workspace_id = excluded.workspace_id`,
      [randomUUID(), user.uid, active.id, user.uid, decision, reason],
    );
    await client.query('commit');
    return { status: 200, body: { instanceId, stageRunId: active.id, decision } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function workflowInstanceCancel(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which instance?', 'no_id');
  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const cancelled = await client.query(
      `update crm.workflow_instances
          set status = 'cancelled', finished_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'running'
        returning id`,
      [id, user.uid],
    );
    if (!cancelled.rowCount) {
      const current = await client.query<{ status: string }>(
        'select status from crm.workflow_instances where id = $1 and workspace_id = $2',
        [id, user.uid],
      );
      await client.query('rollback');
      if (!current.rows[0]) return fail(404, 'No such workflow instance.', 'not_found');
      return fail(409, `This workflow is ${current.rows[0].status}.`, 'not_running');
    }
    await client.query(
      `update crm.workflow_stage_runs set status = 'skipped', exited_at = now(), outcome = 'cancelled'
        where instance_id = $1 and workspace_id = $2 and status = 'active'`,
      [id, user.uid],
    );
    const sequence = await client.query<{ next: string }>(
      `select coalesce(max(sequence), 0) + 1 as next from crm.workflow_events where instance_id = $1`,
      [id],
    );
    await client.query(
      `insert into crm.workflow_events
         (id, workspace_id, instance_id, type, actor_label, payload, sequence)
       values ($1, $2, $3, 'cancelled', $4, '{}'::jsonb, $5)`,
      [randomUUID(), user.uid, id, user.email ?? user.uid, Number(sequence.rows[0].next)],
    );
    await client.query('commit');
    return { status: 200, body: { id, status: 'cancelled' } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
