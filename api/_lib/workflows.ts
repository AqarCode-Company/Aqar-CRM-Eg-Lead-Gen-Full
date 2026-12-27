import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { DbApiResult } from './db.js';
import { decideTransition, validateTemplate } from './workflowMachine.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export type JsonRecord = Record<string, unknown>;
type StageInput = {
  key: string;
  name: string;
  position: number;
  terminal?: boolean;
  approvalRequired?: boolean;
  inputSchema?: JsonRecord;
};
type TransitionInput = { key: string; from: string; to: string; requiredInputKeys?: string[] };

class WorkflowError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
}

function text(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function key(value: unknown): string {
  const result = text(value, 80);
  if (!/^[a-z][a-z0-9_-]*$/.test(result)) throw new WorkflowError(400, 'validation', 'Workflow keys must use lowercase letters, digits, hyphens or underscores.');
  return result;
}

function version(value: unknown): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw new WorkflowError(400, 'validation', 'A positive workflow version is required.');
  return result;
}

function idempotencyKey(value: unknown): string {
  const result = text(value, 160);
  if (result.length < 8) throw new WorkflowError(400, 'validation', 'An idempotency key between 8 and 160 characters is required.');
  return result;
}

function asStages(value: unknown): StageInput[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 50) {
    throw new WorkflowError(400, 'validation', 'A workflow version needs between 2 and 50 stages.');
  }
  const stages = value.map((item, index): StageInput => {
    const row = record(item);
    const position = Number(row.position ?? index);
    const inputSchema = record(row.inputSchema);
    const stage: StageInput = {
      key: key(row.key),
      name: text(row.name, 160),
      position,
      terminal: row.terminal === true,
      approvalRequired: row.approvalRequired === true,
      inputSchema,
    };
    if (!stage.name || !Number.isSafeInteger(position) || position < 0) {
      throw new WorkflowError(400, 'validation', 'Every workflow stage needs a name and a non-negative integer position.');
    }
    validateInputSchema(inputSchema);
    return stage;
  });
  if (new Set(stages.map((item) => item.key)).size !== stages.length || new Set(stages.map((item) => item.position)).size !== stages.length) {
    throw new WorkflowError(400, 'validation', 'Workflow stage keys and positions must be unique within a version.');
  }
  if (stages.filter((item) => item.terminal).length < 1) {
    throw new WorkflowError(400, 'validation', 'A workflow version needs at least one terminal stage.');
  }
  return stages;
}

function asTransitions(value: unknown, stages: StageInput[]): TransitionInput[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 150) {
    throw new WorkflowError(400, 'validation', 'A workflow version needs between 1 and 150 transitions.');
  }
  const stageKeys = new Set(stages.map((item) => item.key));
  const stageByKey = new Map(stages.map((item) => [item.key, item]));
  const transitions = value.map((item): TransitionInput => {
    const row = record(item);
    const from = key(row.from);
    const to = key(row.to);
    const requiredInputKeys = Array.isArray(row.requiredInputKeys)
      ? row.requiredInputKeys.map((field) => key(field))
      : [];
    if (!stageKeys.has(from) || !stageKeys.has(to) || from === to) {
      throw new WorkflowError(400, 'validation', 'Every transition must connect two different stages in the same version.');
    }
    if (new Set(requiredInputKeys).size !== requiredInputKeys.length) {
      throw new WorkflowError(400, 'validation', 'Transition input keys must be unique.');
    }
    const definedFields = new Set(Object.keys(stageByKey.get(from)?.inputSchema ?? {}));
    if (requiredInputKeys.some((field) => !definedFields.has(field))) {
      throw new WorkflowError(400, 'validation', `Transition ${text(row.key, 80)} requires an input not defined by its source stage.`);
    }
    return { key: key(row.key), from, to, requiredInputKeys };
  });
  if (new Set(transitions.map((item) => item.key)).size !== transitions.length
    || new Set(transitions.map((item) => `${item.from}:${item.to}`)).size !== transitions.length) {
    throw new WorkflowError(400, 'validation', 'Workflow transition keys and edges must be unique within a version.');
  }
  const incoming = new Map<string, number>();
  for (const transition of transitions) {
    incoming.set(transition.to, (incoming.get(transition.to) ?? 0) + 1);
  }
  const roots = stages.filter((stage) => !incoming.has(stage.key));
  const definition = {
    stages: stages.map((stage) => ({
      id: stage.key,
      key: stage.key,
      kind: stage.terminal ? 'terminal' as const : roots.some((root) => root.key === stage.key)
        ? 'start' as const : stage.approvalRequired ? 'approval' as const : 'active' as const,
    })),
    transitions: transitions.map((transition) => ({
      name: transition.key,
      from: transition.from,
      to: transition.to,
      guard: { requiredFields: transition.requiredInputKeys },
      requiresApproval: stageByKey.get(transition.from)?.approvalRequired,
    })),
  };
  const problems = validateTemplate(definition);
  if (problems.length) throw new WorkflowError(400, 'validation', problems[0].detail);

  const children = new Map<string, string[]>();
  for (const transition of transitions) children.set(transition.from, [...(children.get(transition.from) ?? []), transition.to]);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const walk = (stageKey: string) => {
    if (visiting.has(stageKey)) throw new WorkflowError(400, 'validation', 'Workflow transitions cannot contain a cycle. Use the controlled reopen action instead.');
    if (visited.has(stageKey)) return;
    visiting.add(stageKey);
    for (const next of children.get(stageKey) ?? []) walk(next);
    visiting.delete(stageKey);
    visited.add(stageKey);
  };
  walk(roots[0].key);
  if (visited.size !== stages.length) throw new WorkflowError(400, 'validation', 'Every workflow stage must be reachable from the single start stage.');
  return transitions;
}

function validateInputSchema(schema: JsonRecord): void {
  if (Object.keys(schema).length > 50) throw new WorkflowError(400, 'validation', 'A stage may define at most 50 input fields.');
  for (const [field, raw] of Object.entries(schema)) {
    key(field);
    const definition = record(raw);
    if (!['string', 'number', 'boolean'].includes(String(definition.type))) {
      throw new WorkflowError(400, 'validation', `Unsupported workflow input type for ${field}.`);
    }
    if (definition.maxLength !== undefined && (!Number.isSafeInteger(definition.maxLength) || Number(definition.maxLength) < 1 || Number(definition.maxLength) > 10000)) {
      throw new WorkflowError(400, 'validation', `Invalid maximum length for ${field}.`);
    }
    if (definition.enum !== undefined && (!Array.isArray(definition.enum) || definition.enum.length < 1 || definition.enum.length > 50)) {
      throw new WorkflowError(400, 'validation', `Invalid allowed values for ${field}.`);
    }
  }
}

/**
 * A required field is missing when it is absent, null, or text that trims to nothing. The trim
 * matters: `decideTransition` treats a blank string as absent, so without it a space would satisfy
 * the required review note here and then fail the machine's own guard one layer down.
 */
function isMissing(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function validateInputs(schema: JsonRecord, current: JsonRecord, incoming: JsonRecord, extraRequired: string[] = []): JsonRecord {
  validateInputSchema(schema);
  const allowed = new Set(Object.keys(schema));
  const unknown = Object.keys(incoming).find((field) => !allowed.has(field));
  if (unknown) throw new WorkflowError(400, 'validation', `Input field ${unknown} is not defined for this stage.`);
  const merged = { ...current, ...incoming };
  for (const [field, raw] of Object.entries(schema)) {
    const definition = record(raw);
    const value = merged[field];
    if (definition.required === true && isMissing(value)) {
      throw new WorkflowError(400, 'validation', `Required workflow input is missing: ${field}.`);
    }
    if (value === undefined || value === null) continue;
    if (definition.type === 'string') {
      if (typeof value !== 'string' || (typeof definition.maxLength === 'number' && value.length > definition.maxLength)) {
        throw new WorkflowError(400, 'validation', `Workflow input ${field} is invalid.`);
      }
    } else if (definition.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new WorkflowError(400, 'validation', `Workflow input ${field} is invalid.`);
    } else if (definition.type === 'boolean' && typeof value !== 'boolean') {
      throw new WorkflowError(400, 'validation', `Workflow input ${field} is invalid.`);
    }
    if (Array.isArray(definition.enum) && !definition.enum.includes(value)) {
      throw new WorkflowError(400, 'validation', `Workflow input ${field} is not an allowed value.`);
    }
  }
  for (const required of extraRequired) {
    if (isMissing(merged[required])) {
      throw new WorkflowError(400, 'validation', `Required workflow input is missing: ${required}.`);
    }
  }
  return merged;
}

async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await run(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function instanceSnapshot(client: Pool | PoolClient, workspaceId: string, instanceId: string): Promise<JsonRecord> {
  const instance = await client.query(
    `select i.id, i.title, i.status, i.version, i.template_version_id as "templateVersionId",
            i.current_stage_id as "currentStageId", s.stage_key as "currentStageKey", s.name as "currentStageName",
            s.approval_required as "approvalRequired", s.is_terminal as "isTerminal", s.input_schema as "inputSchema",
            i.started_at as "startedAt", i.completed_at as "completedAt", i.paused_at as "pausedAt"
       from crm.workflow_instances i
       join crm.workflow_stage_definitions s
         on s.workspace_id = i.workspace_id and s.template_version_id = i.template_version_id and s.id = i.current_stage_id
      where i.workspace_id = $1 and i.id = $2`,
    [workspaceId, instanceId],
  );
  if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
  const runs = await client.query(
    `select r.id, r.run_no as "runNo", r.status, r.input_data as "inputData", r.entered_at as "enteredAt",
            r.exited_at as "exitedAt", r.due_at as "dueAt", s.stage_key as "stageKey", s.name as "stageName"
       from crm.workflow_stage_runs r
       join crm.workflow_stage_definitions s
         on s.workspace_id = r.workspace_id and s.template_version_id = r.template_version_id and s.id = r.stage_definition_id
      where r.workspace_id = $1 and r.workflow_instance_id = $2
      order by r.run_no`,
    [workspaceId, instanceId],
  );
  const events = await client.query(
    `select id, event_type as "eventType", actor_uid as "actorUid", payload, created_at as "createdAt"
       from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 order by created_at, id`,
    [workspaceId, instanceId],
  );
  const assignments = await client.query(
    `select a.stage_run_id as "stageRunId", a.assignee_uid as "assigneeUid", a.status, a.assigned_at as "assignedAt", a.ended_at as "endedAt"
       from crm.workflow_assignments a where a.workspace_id = $1 and a.workflow_instance_id = $2 order by a.assigned_at, a.id`,
    [workspaceId, instanceId],
  );
  const approvals = await client.query(
    `select id, stage_run_id as "stageRunId", request_no as "requestNo", status, decision_note as "decisionNote",
            requested_at as "requestedAt", decided_at as "decidedAt"
       from crm.workflow_approvals where workspace_id = $1 and workflow_instance_id = $2 order by requested_at, id`,
    [workspaceId, instanceId],
  );
  const transitions = await client.query(
    `select t.transition_key as "key", s.name as "targetName", t.required_input_keys as "requiredInputs"
       from crm.workflow_transition_rules t
       join crm.workflow_stage_definitions s on s.workspace_id = t.workspace_id
         and s.template_version_id = t.template_version_id and s.id = t.to_stage_id
      where t.workspace_id = $1 and t.template_version_id = $2 and t.from_stage_id = $3
      order by t.transition_key`,
    [workspaceId, instance.rows[0].templateVersionId, instance.rows[0].currentStageId],
  );
  return { ...instance.rows[0], runs: runs.rows, assignments: assignments.rows, approvals: approvals.rows,
    events: events.rows, transitions: transitions.rows };
}

/** What each list filter means. `open` is the work still to do: running, or paused and waiting. */
const INSTANCE_FILTERS: Record<string, readonly string[]> = {
  open: ['active', 'paused'],
  completed: ['completed'],
  cancelled: ['cancelled'],
  all: ['active', 'paused', 'completed', 'cancelled'],
};

/** Every started workflow, the longest-waiting stage first, so nothing started is ever lost from view. */
async function listInstances(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const filter = text(payload.status, 20) || 'open';
  if (!Object.hasOwn(INSTANCE_FILTERS, filter)) throw new WorkflowError(400, 'validation', 'Unsupported workflow status filter.');
  const requested = Number(payload.limit ?? 50);
  const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, Math.floor(requested))) : 50;
  const [rows, counts] = await Promise.all([
    pool.query(
      `select i.id, i.title, i.status, t.name as "templateName", v.version_no as "versionNo",
              s.name as "stageName", i.started_at as "startedAt", r.entered_at as "stageEnteredAt", r.due_at as "dueAt",
              exists (select 1 from crm.workflow_approvals a
                       where a.workspace_id = i.workspace_id and a.stage_run_id = r.id and a.status = 'pending') as "awaitingApproval"
         from crm.workflow_instances i
         join crm.workflow_template_versions v on v.workspace_id = i.workspace_id and v.id = i.template_version_id
         join crm.workflow_templates t on t.workspace_id = v.workspace_id and t.id = v.template_id
         join crm.workflow_stage_definitions s on s.workspace_id = i.workspace_id
          and s.template_version_id = i.template_version_id and s.id = i.current_stage_id
         left join crm.workflow_stage_runs r on r.workspace_id = i.workspace_id
          and r.workflow_instance_id = i.id and r.status = 'active'
        where i.workspace_id = $1 and i.status = any($2::text[])
        order by r.entered_at nulls last, i.started_at desc, i.id
        limit $3`,
      [workspaceId, INSTANCE_FILTERS[filter], limit + 1],
    ),
    pool.query<{ status: string; count: number }>(
      'select status, count(*)::int as count from crm.workflow_instances where workspace_id = $1 group by status',
      [workspaceId],
    ),
  ]);
  return {
    status: 200,
    body: {
      instances: rows.rows.slice(0, limit),
      hasMore: rows.rows.length > limit,
      counts: Object.fromEntries(counts.rows.map((row) => [row.status, row.count])),
    },
  };
}

async function createTemplate(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const templateKey = key(payload.templateKey);
  const name = text(payload.name, 160);
  if (!name) throw new WorkflowError(400, 'validation', 'A workflow template name is required.');
  const stages = asStages(payload.stages);
  const transitions = asTransitions(payload.transitions, stages);
  return transaction(pool, async (client) => {
    const templateId = randomUUID();
    const versionId = randomUUID();
    await client.query(
      `insert into crm.workflow_templates (id, workspace_id, template_key, name, description, created_by_uid)
       values ($1, $2, $3, $4, $5, $2)`,
      [templateId, workspaceId, templateKey, name, text(payload.description, 2000)],
    );
    await client.query(
      `insert into crm.workflow_template_versions (id, workspace_id, template_id, version_no, created_by_uid)
       values ($1, $2, $3, 1, $2)`,
      [versionId, workspaceId, templateId],
    );
    const stageIds = new Map<string, string>();
    for (const stage of stages) {
      const stageId = randomUUID();
      stageIds.set(stage.key, stageId);
      await client.query(
        `insert into crm.workflow_stage_definitions
          (id, workspace_id, template_version_id, stage_key, name, position, is_terminal, approval_required, input_schema)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
        [stageId, workspaceId, versionId, stage.key, stage.name, stage.position, stage.terminal, stage.approvalRequired, JSON.stringify(stage.inputSchema ?? {})],
      );
    }
    for (const transition of transitions) {
      await client.query(
        `insert into crm.workflow_transition_rules
          (id, workspace_id, template_version_id, transition_key, from_stage_id, to_stage_id, required_input_keys)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [randomUUID(), workspaceId, versionId, transition.key, stageIds.get(transition.from), stageIds.get(transition.to), transition.requiredInputKeys ?? []],
      );
    }
    return { status: 201, body: { templateId, versionId, versionNo: 1, status: 'draft' } };
  });
}

async function listTemplates(pool: Pool, workspaceId: string): Promise<DbApiResult> {
  const result = await pool.query(
    `select t.id, t.template_key as "templateKey", t.name, t.description, t.created_at as "createdAt",
            coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'versionNo', v.version_no, 'status', v.status,
              'createdAt', v.created_at, 'publishedAt', v.published_at) order by v.version_no)
              filter (where v.id is not null), '[]'::jsonb) as versions
       from crm.workflow_templates t
       left join crm.workflow_template_versions v on v.workspace_id = t.workspace_id and v.template_id = t.id
      where t.workspace_id = $1 group by t.id order by t.updated_at desc, t.id`,
    [workspaceId],
  );
  return { status: 200, body: { templates: result.rows } };
}

async function reviseTemplate(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const templateId = text(payload.templateId, 80);
  if (!templateId) throw new WorkflowError(400, 'validation', 'A workflow template id is required.');
  return transaction(pool, async (client) => {
    const template = await client.query<{ id: string }>(
      `select id from crm.workflow_templates where workspace_id = $1 and id = $2 for update`,
      [workspaceId, templateId],
    );
    if (!template.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow template not found.');
    const versions = await client.query<{ id: string; version_no: number; status: string }>(
      `select id, version_no, status from crm.workflow_template_versions where workspace_id = $1 and template_id = $2 order by version_no desc for update`,
      [workspaceId, templateId],
    );
    if (versions.rows.some((item) => item.status === 'draft')) throw new WorkflowError(409, 'draft_exists', 'Publish or remove the existing draft before creating another version.');
    const source = versions.rows.find((item) => item.status === 'published');
    if (!source) throw new WorkflowError(409, 'no_published_version', 'Publish the first version before creating a revision.');
    const versionId = randomUUID();
    const versionNo = Math.max(...versions.rows.map((item) => item.version_no)) + 1;
    await client.query(
      `insert into crm.workflow_template_versions (id, workspace_id, template_id, version_no, created_by_uid)
       values ($1, $2, $3, $4, $2)`,
      [versionId, workspaceId, templateId, versionNo],
    );
    const oldStages = await client.query<{ id: string; stage_key: string; name: string; position: number; is_terminal: boolean; approval_required: boolean; input_schema: JsonRecord }>(
      `select id, stage_key, name, position, is_terminal, approval_required, input_schema
         from crm.workflow_stage_definitions where workspace_id = $1 and template_version_id = $2 order by position`,
      [workspaceId, source.id],
    );
    const idMap = new Map<string, string>();
    for (const stage of oldStages.rows) {
      const newId = randomUUID();
      idMap.set(stage.id, newId);
      await client.query(
        `insert into crm.workflow_stage_definitions
          (id, workspace_id, template_version_id, stage_key, name, position, is_terminal, approval_required, input_schema)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
        [newId, workspaceId, versionId, stage.stage_key, stage.name, stage.position, stage.is_terminal, stage.approval_required, JSON.stringify(stage.input_schema)],
      );
    }
    const oldTransitions = await client.query<{ transition_key: string; from_stage_id: string; to_stage_id: string; required_input_keys: string[] }>(
      `select transition_key, from_stage_id, to_stage_id, required_input_keys
         from crm.workflow_transition_rules where workspace_id = $1 and template_version_id = $2`,
      [workspaceId, source.id],
    );
    for (const transition of oldTransitions.rows) {
      const fromStageId = idMap.get(transition.from_stage_id);
      const toStageId = idMap.get(transition.to_stage_id);
      if (!fromStageId || !toStageId) throw new WorkflowError(409, 'invalid_template', 'The source version has a transition outside its stage set.');
      await client.query(
        `insert into crm.workflow_transition_rules
          (id, workspace_id, template_version_id, transition_key, from_stage_id, to_stage_id, required_input_keys)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [randomUUID(), workspaceId, versionId, transition.transition_key, fromStageId, toStageId, transition.required_input_keys],
      );
    }
    return { status: 201, body: { templateId, versionId, versionNo, status: 'draft', copiedFromVersion: source.version_no } };
  });
}

async function publishTemplate(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const versionId = text(payload.versionId, 80);
  if (!versionId) throw new WorkflowError(400, 'validation', 'A workflow version id is required.');
  return transaction(pool, async (client) => {
    const versionRow = await client.query<{ status: string }>(
      `select status from crm.workflow_template_versions where workspace_id = $1 and id = $2 for update`,
      [workspaceId, versionId],
    );
    if (!versionRow.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow template version not found.');
    if (versionRow.rows[0].status !== 'draft') throw new WorkflowError(409, 'conflict', 'Only a draft workflow version can be published.');
    const stages = await client.query<{ id: string; is_terminal: boolean; position: number }>(
      `select id, is_terminal, position from crm.workflow_stage_definitions where workspace_id = $1 and template_version_id = $2 order by position`,
      [workspaceId, versionId],
    );
    const transitions = await client.query<{ from_stage_id: string; to_stage_id: string }>(
      `select from_stage_id, to_stage_id from crm.workflow_transition_rules where workspace_id = $1 and template_version_id = $2`,
      [workspaceId, versionId],
    );
    const stageIds = new Set(stages.rows.map((stage) => stage.id));
    const incoming = new Set(transitions.rows.map((item) => item.to_stage_id));
    const outgoing = new Set(transitions.rows.map((item) => item.from_stage_id));
    if (stages.rows.length < 2 || !stages.rows.some((stage) => stage.is_terminal)
      || stages.rows.filter((stage) => !incoming.has(stage.id)).length !== 1
      || stages.rows.some((stage) => !stage.is_terminal && !outgoing.has(stage.id))
      || transitions.rows.some((item) => !stageIds.has(item.from_stage_id) || !stageIds.has(item.to_stage_id))) {
      throw new WorkflowError(400, 'validation', 'The workflow draft does not have a valid start, connected stages and terminal stage.');
    }
    await client.query(
      `update crm.workflow_template_versions set status = 'published', published_at = now()
        where workspace_id = $1 and id = $2`,
      [workspaceId, versionId],
    );
    return { status: 200, body: { versionId, status: 'published' } };
  });
}

async function seedValidationTemplate(pool: Pool, workspaceId: string): Promise<DbApiResult> {
  const existing = await pool.query<{ id: string; version_id: string | null; version_no: number | null; status: string | null }>(
    `select t.id, v.id as version_id, v.version_no, v.status
       from crm.workflow_templates t
       left join lateral (
         select id, version_no, status from crm.workflow_template_versions
          where workspace_id = t.workspace_id and template_id = t.id order by version_no desc limit 1
       ) v on true
      where t.workspace_id = $1 and t.template_key = 'problem-validation'`,
    [workspaceId],
  );
  if (existing.rowCount) {
    const row = existing.rows[0];
    // Creation and publication are separate transactions, so a failure in between leaves the
    // template with a draft version and every later call would hand back a version that
    // `startWorkflow` refuses. Finish the publish instead of returning a dead end.
    if (row.version_id && row.status === 'draft') {
      const published = await publishTemplate(pool, workspaceId, { versionId: row.version_id });
      if (published.status !== 200) return published;
      return { status: 200, body: { templateId: row.id, versionId: row.version_id, versionNo: row.version_no, status: 'published', existing: true } };
    }
    return { status: 200, body: { templateId: row.id, versionId: row.version_id, versionNo: row.version_no, status: row.status, existing: true } };
  }
  const { PROBLEM_VALIDATION_TEMPLATE } = await import('./workflowValidationTemplate.js');
  const created = await createTemplate(pool, workspaceId, PROBLEM_VALIDATION_TEMPLATE);
  if (created.status !== 201) return created;
  const createdBody = record(created.body);
  const versionId = text(createdBody.versionId, 80);
  const published = await publishTemplate(pool, workspaceId, { versionId });
  if (published.status !== 200) return published;
  return { status: 201, body: { ...record(published.body), templateId: createdBody.templateId, versionNo: 1, existing: false } };
}

async function startWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const templateVersionId = text(payload.templateVersionId, 80);
  const title = text(payload.title, 200);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  if (!templateVersionId || !title) throw new WorkflowError(400, 'validation', 'A published template version and workflow title are required.');
  return transaction(pool, async (client) => {
    await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`workflow-start:${workspaceId}:${requestKey}`]);
    const existing = await client.query<{ id: string; template_version_id: string; title: string }>(
      `select id, template_version_id, title from crm.workflow_instances where workspace_id = $1 and start_idempotency_key = $2`,
      [workspaceId, requestKey],
    );
    if (existing.rowCount) {
      if (existing.rows[0].template_version_id !== templateVersionId || existing.rows[0].title !== title) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow start.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, existing.rows[0].id) } };
    }
    const published = await client.query<{ template_id: string }>(
      `select template_id from crm.workflow_template_versions
        where workspace_id = $1 and id = $2 and status = 'published' for share`,
      [workspaceId, templateVersionId],
    );
    if (!published.rowCount) throw new WorkflowError(404, 'not_found', 'Published workflow template version not found.');
    const firstStage = await client.query<{ id: string }>(
      `select s.id from crm.workflow_stage_definitions s
        where s.workspace_id = $1 and s.template_version_id = $2
          and not exists (select 1 from crm.workflow_transition_rules t where t.workspace_id = s.workspace_id and t.to_stage_id = s.id)
        order by s.position limit 1`,
      [workspaceId, templateVersionId],
    );
    if (!firstStage.rowCount) throw new WorkflowError(409, 'invalid_template', 'The published workflow version has no start stage.');
    const instanceId = randomUUID();
    const stageRunId = randomUUID();
    await client.query(
      `insert into crm.workflow_instances
        (id, workspace_id, template_version_id, current_stage_id, title, start_idempotency_key, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $2)`,
      [instanceId, workspaceId, templateVersionId, firstStage.rows[0].id, title, requestKey],
    );
    await client.query(
      `insert into crm.workflow_stage_runs (id, workspace_id, workflow_instance_id, template_version_id, stage_definition_id, run_no, entered_by_uid)
       values ($1, $2, $3, $4, $5, 1, $2)`,
      [stageRunId, workspaceId, instanceId, templateVersionId, firstStage.rows[0].id],
    );
    await client.query(
      `insert into crm.workflow_assignments (id, workspace_id, workflow_instance_id, stage_run_id, assignee_uid, assigned_by_uid)
       values ($1, $2, $3, $4, $2, $2)`,
      [randomUUID(), workspaceId, instanceId, stageRunId],
    );
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'started', $2, $5, jsonb_build_object('templateVersionId', $6::text))`,
      [randomUUID(), workspaceId, instanceId, stageRunId, requestKey, templateVersionId],
    );
    return { status: 201, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => `${JSON.stringify(name)}:${stableJson(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function transitionWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const transitionKey = key(payload.transitionKey);
  const expectedVersion = version(payload.expectedVersion);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  const input = record(payload.inputs);
  if (!instanceId) throw new WorkflowError(400, 'validation', 'A workflow instance id is required.');
  return transaction(pool, async (client) => {
    const instanceResult = await client.query<{
      template_version_id: string; current_stage_id: string; status: string; version: number;
    }>(
      `select template_version_id, current_stage_id, status, version from crm.workflow_instances
        where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instanceResult.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const instance = instanceResult.rows[0];
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events
        where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      const saved = replay.rows[0].payload;
      if (replay.rows[0].event_type !== 'transitioned' || saved.transitionKey !== transitionKey
        || Number(saved.expectedVersion) !== expectedVersion || stableJson(saved.inputs) !== stableJson(input)) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (instance.status !== 'active') throw new WorkflowError(409, 'conflict', 'Only an active workflow can transition.');
    if (instance.version !== expectedVersion) throw new WorkflowError(409, 'stale_version', 'The workflow changed. Reload it before trying again.');
    const runResult = await client.query<{
      id: string; run_no: number; input_data: JsonRecord; approval_required: boolean; input_schema: JsonRecord;
    }>(
      `select r.id, r.run_no, r.input_data, s.approval_required, s.input_schema
         from crm.workflow_stage_runs r
         join crm.workflow_stage_definitions s
           on s.workspace_id = r.workspace_id and s.template_version_id = r.template_version_id and s.id = r.stage_definition_id
        where r.workspace_id = $1 and r.workflow_instance_id = $2 and r.stage_definition_id = $3 and r.status = 'active'
        for update of r`,
      [workspaceId, instanceId, instance.current_stage_id],
    );
    if (!runResult.rowCount) throw new WorkflowError(409, 'invalid_state', 'The active workflow stage run is missing.');
    const run = runResult.rows[0];
    const edge = await client.query<{ to_stage_id: string; required_input_keys: string[] }>(
      `select to_stage_id, required_input_keys from crm.workflow_transition_rules
        where workspace_id = $1 and template_version_id = $2 and from_stage_id = $3 and transition_key = $4`,
      [workspaceId, instance.template_version_id, instance.current_stage_id, transitionKey],
    );
    if (!edge.rowCount) throw new WorkflowError(400, 'invalid_transition', 'That transition is not allowed from the current workflow stage.');
    const mergedInput = validateInputs(run.input_schema, record(run.input_data), input, edge.rows[0].required_input_keys);
    let approvalState: 'approved' | 'rejected' | undefined;
    if (run.approval_required) {
      const approval = await client.query<{ status: string }>(
        `select status from crm.workflow_approvals where workspace_id = $1 and stage_run_id = $2 order by request_no desc limit 1`,
        [workspaceId, run.id],
      );
      if (approval.rowCount && (approval.rows[0].status === 'approved' || approval.rows[0].status === 'rejected')) {
        approvalState = approval.rows[0].status;
      }
    }
    const decision = decideTransition({
      stages: [],
      transitions: [{
        name: transitionKey,
        from: instance.current_stage_id,
        to: edge.rows[0].to_stage_id,
        guard: { requiredFields: edge.rows[0].required_input_keys },
        requiresApproval: run.approval_required,
      }],
    }, instance.current_stage_id, transitionKey, { fields: mergedInput, approval: approvalState });
    if (!decision.ok) {
      const status = decision.code === 'approval_required' || decision.code === 'approval_rejected' ? 409 : 400;
      const code = decision.code === 'approval_required' || decision.code === 'approval_rejected'
        ? decision.code : 'validation';
      throw new WorkflowError(status, code, decision.error);
    }
    await client.query(
      `update crm.workflow_stage_runs set status = 'completed', input_data = $3::jsonb, exited_at = now()
        where workspace_id = $1 and id = $2 and status = 'active'`,
      [workspaceId, run.id, JSON.stringify(mergedInput)],
    );
    await client.query(`update crm.workflow_assignments set status = 'ended', ended_at = now() where workspace_id = $1 and stage_run_id = $2 and status = 'active'`, [workspaceId, run.id]);
    const nextRunId = randomUUID();
    const nextStage = decision.to;
    await client.query(
      `insert into crm.workflow_stage_runs (id, workspace_id, workflow_instance_id, template_version_id, stage_definition_id, run_no, entered_by_uid)
       values ($1, $2, $3, $4, $5, $6, $2)`,
      [nextRunId, workspaceId, instanceId, instance.template_version_id, nextStage, run.run_no + 1],
    );
    await client.query(
      `insert into crm.workflow_assignments (id, workspace_id, workflow_instance_id, stage_run_id, assignee_uid, assigned_by_uid)
       values ($1, $2, $3, $4, $2, $2)`,
      [randomUUID(), workspaceId, instanceId, nextRunId],
    );
    await client.query(
      `update crm.workflow_instances set current_stage_id = $3, version = version + 1
        where workspace_id = $1 and id = $2`,
      [workspaceId, instanceId, nextStage],
    );
    await client.query(
      `insert into crm.workflow_events
        (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'transitioned', $2, $5, $6::jsonb)`,
      [randomUUID(), workspaceId, instanceId, run.id, requestKey, JSON.stringify({ transitionKey, expectedVersion, inputs: input, toStageId: nextStage })],
    );
    return { status: 200, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function completeWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const expectedVersion = version(payload.expectedVersion);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  const input = record(payload.inputs);
  if (!instanceId) throw new WorkflowError(400, 'validation', 'A workflow instance id is required.');
  return transaction(pool, async (client) => {
    const instanceResult = await client.query<{ template_version_id: string; current_stage_id: string; status: string; version: number }>(
      `select template_version_id, current_stage_id, status, version from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instanceResult.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const instance = instanceResult.rows[0];
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      const saved = replay.rows[0].payload;
      if (replay.rows[0].event_type !== 'completed' || Number(saved.expectedVersion) !== expectedVersion || stableJson(saved.inputs) !== stableJson(input)) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (instance.status !== 'active') throw new WorkflowError(409, 'conflict', 'Only an active workflow can complete.');
    if (instance.version !== expectedVersion) throw new WorkflowError(409, 'stale_version', 'The workflow changed. Reload it before trying again.');
    const runResult = await client.query<{ id: string; is_terminal: boolean; approval_required: boolean; input_schema: JsonRecord; input_data: JsonRecord }>(
      `select r.id, s.is_terminal, s.approval_required, s.input_schema, r.input_data
         from crm.workflow_stage_runs r join crm.workflow_stage_definitions s
           on s.workspace_id = r.workspace_id and s.template_version_id = r.template_version_id and s.id = r.stage_definition_id
        where r.workspace_id = $1 and r.workflow_instance_id = $2 and r.stage_definition_id = $3 and r.status = 'active'
        for update of r`,
      [workspaceId, instanceId, instance.current_stage_id],
    );
    if (!runResult.rowCount || !runResult.rows[0].is_terminal) throw new WorkflowError(409, 'invalid_state', 'A workflow can complete only from its terminal stage.');
    const run = runResult.rows[0];
    const mergedInput = validateInputs(run.input_schema, record(run.input_data), input);
    if (run.approval_required) {
      const approval = await client.query<{ status: string }>(
        `select status from crm.workflow_approvals where workspace_id = $1 and stage_run_id = $2 order by request_no desc limit 1`,
        [workspaceId, run.id],
      );
      if (!approval.rowCount || approval.rows[0].status !== 'approved') throw new WorkflowError(409, 'approval_required', 'An approved review is required before completion.');
    }
    await client.query(`update crm.workflow_stage_runs set status = 'completed', input_data = $3::jsonb, exited_at = now() where workspace_id = $1 and id = $2`, [workspaceId, run.id, JSON.stringify(mergedInput)]);
    await client.query(`update crm.workflow_assignments set status = 'ended', ended_at = now() where workspace_id = $1 and stage_run_id = $2 and status = 'active'`, [workspaceId, run.id]);
    await client.query(`update crm.workflow_instances set status = 'completed', completed_at = now(), version = version + 1 where workspace_id = $1 and id = $2`, [workspaceId, instanceId]);
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'completed', $2, $5, $6::jsonb)`,
      [randomUUID(), workspaceId, instanceId, run.id, requestKey, JSON.stringify({ expectedVersion, inputs: input })],
    );
    return { status: 200, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function requestApproval(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  const input = record(payload.inputs);
  if (!instanceId) throw new WorkflowError(400, 'validation', 'A workflow instance id is required.');
  return transaction(pool, async (client) => {
    const instance = await client.query<{ current_stage_id: string; status: string; version: number }>(
      `select current_stage_id, status, version from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const run = await client.query<{ id: string; approval_required: boolean; input_schema: JsonRecord; input_data: JsonRecord }>(
      `select r.id, r.input_data, s.approval_required, s.input_schema from crm.workflow_stage_runs r join crm.workflow_stage_definitions s
         on s.workspace_id = r.workspace_id and s.template_version_id = r.template_version_id and s.id = r.stage_definition_id
        where r.workspace_id = $1 and r.workflow_instance_id = $2 and r.stage_definition_id = $3 and r.status = 'active'`,
      [workspaceId, instanceId, instance.rows[0].current_stage_id],
    );
    const existingEvent = await client.query<{ id: string; event_type: string }>(
      `select id, event_type from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (existingEvent.rowCount) {
      if (existingEvent.rows[0].event_type !== 'approval_requested') throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      const savedEvent = await client.query<{ payload: JsonRecord }>(
        `select payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
        [workspaceId, instanceId, requestKey],
      );
      if (stableJson(savedEvent.rows[0]?.payload.inputs ?? {}) !== stableJson(input)) throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for different approval inputs.');
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    // Only a fresh request depends on the instance still being active and on this stage still
    // requiring approval; a replay of one that was accepted must not turn into a conflict.
    if (instance.rows[0].status !== 'active') throw new WorkflowError(409, 'conflict', 'Approval can be requested only for an active workflow.');
    if (!run.rowCount || !run.rows[0].approval_required) throw new WorkflowError(400, 'approval_not_required', 'The current stage does not require approval.');
    const mergedInput = validateInputs(run.rows[0].input_schema, record(run.rows[0].input_data), input);
    await client.query(`update crm.workflow_stage_runs set input_data = $3::jsonb where workspace_id = $1 and id = $2 and status = 'active'`, [workspaceId, run.rows[0].id, JSON.stringify(mergedInput)]);
    const latest = await client.query<{ request_no: number; status: string }>(
      `select request_no, status from crm.workflow_approvals where workspace_id = $1 and stage_run_id = $2 order by request_no desc limit 1`,
      [workspaceId, run.rows[0].id],
    );
    if (latest.rowCount && latest.rows[0].status === 'pending') throw new WorkflowError(409, 'approval_pending', 'An approval request is already pending for this stage.');
    const requestNo = (latest.rows[0]?.request_no ?? 0) + 1;
    const approvalId = randomUUID();
    await client.query(
      `insert into crm.workflow_approvals (id, workspace_id, workflow_instance_id, stage_run_id, request_no, requested_by_uid)
       values ($1, $2, $3, $4, $5, $2)`,
      [approvalId, workspaceId, instanceId, run.rows[0].id, requestNo],
    );
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'approval_requested', $2, $5, $6::jsonb)`,
      [randomUUID(), workspaceId, instanceId, run.rows[0].id, requestKey, JSON.stringify({ approvalId, requestNo, inputs: input })],
    );
    return { status: 201, body: { approvalId, requestNo, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function decideApproval(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const approvalId = text(payload.approvalId, 80);
  const decision = text(payload.decision, 20);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  if (!instanceId || !approvalId || !['approved', 'rejected'].includes(decision)) throw new WorkflowError(400, 'validation', 'An instance, approval and approved/rejected decision are required.');
  return transaction(pool, async (client) => {
    const instance = await client.query<{ status: string }>(
      `select status from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      const saved = replay.rows[0].payload;
      if (replay.rows[0].event_type !== decision || saved.approvalId !== approvalId || saved.note !== text(payload.note, 2000)) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (instance.rows[0].status !== 'active') throw new WorkflowError(409, 'conflict', 'Approval can be decided only for an active workflow.');
    const approval = await client.query<{ stage_run_id: string; status: string }>(
      `select stage_run_id, status from crm.workflow_approvals where workspace_id = $1 and workflow_instance_id = $2 and id = $3 for update`,
      [workspaceId, instanceId, approvalId],
    );
    if (!approval.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow approval not found.');
    if (approval.rows[0].status !== 'pending') throw new WorkflowError(409, 'conflict', 'This approval has already been decided.');
    // A cancelled and reopened instance starts a new stage run; a pending approval from the run it
    // replaced is stale, and deciding it would write a decision for a stage nobody is on.
    const activeRun = await client.query<{ id: string }>(
      `select id from crm.workflow_stage_runs
        where workspace_id = $1 and workflow_instance_id = $2 and status = 'active'`,
      [workspaceId, instanceId],
    );
    if (!activeRun.rowCount || activeRun.rows[0].id !== approval.rows[0].stage_run_id) {
      throw new WorkflowError(409, 'stale_approval', 'This approval belongs to a stage run that is no longer active.');
    }
    await client.query(
      `update crm.workflow_approvals set status = $4, decided_by_uid = $2, decision_note = $5, decided_at = now()
        where workspace_id = $1 and id = $3 and status = 'pending'`,
      [workspaceId, workspaceId, approvalId, decision, text(payload.note, 2000)],
    );
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, $5, $2, $6, $7::jsonb)`,
      [randomUUID(), workspaceId, instanceId, approval.rows[0].stage_run_id, decision, requestKey, JSON.stringify({ approvalId, note: text(payload.note, 2000) })],
    );
    return { status: 200, body: { approvalId, status: decision, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function controlWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const operation = text(payload.operation, 20);
  const expectedVersion = version(payload.expectedVersion);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  if (!instanceId || !['pause', 'resume', 'cancel'].includes(operation)) throw new WorkflowError(400, 'validation', 'A workflow instance and pause/resume/cancel operation are required.');
  return transaction(pool, async (client) => {
    const instance = await client.query<{ status: string; version: number; current_stage_id: string }>(
      `select status, version, current_stage_id from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const eventType = operation === 'pause' ? 'paused' : operation === 'resume' ? 'resumed' : 'cancelled';
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      if (replay.rows[0].event_type !== eventType || Number(replay.rows[0].payload.expectedVersion) !== expectedVersion) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (instance.rows[0].version !== expectedVersion) throw new WorkflowError(409, 'stale_version', 'The workflow changed. Reload it before trying again.');
    const expectedStatus = operation === 'pause' ? 'active' : operation === 'resume' ? 'paused' : ['active', 'paused'].includes(instance.rows[0].status) ? instance.rows[0].status : '';
    if (!expectedStatus || instance.rows[0].status !== expectedStatus) throw new WorkflowError(409, 'conflict', `Cannot ${operation} a workflow in its current state.`);
    if (operation === 'cancel') {
      const cancelled = await client.query<{ id: string }>(`update crm.workflow_stage_runs set status = 'cancelled', exited_at = now() where workspace_id = $1 and workflow_instance_id = $2 and stage_definition_id = $3 and status = 'active' returning id`, [workspaceId, instanceId, instance.rows[0].current_stage_id]);
      if (cancelled.rowCount) await client.query(`update crm.workflow_assignments set status = 'ended', ended_at = now() where workspace_id = $1 and stage_run_id = $2 and status = 'active'`, [workspaceId, cancelled.rows[0].id]);
    }
    const status = operation === 'pause' ? 'paused' : operation === 'resume' ? 'active' : 'cancelled';
    await client.query(
      `update crm.workflow_instances set status = $3, paused_at = case when $3 = 'paused' then now() else null end,
        cancelled_at = case when $3 = 'cancelled' then now() else null end, version = version + 1 where workspace_id = $1 and id = $2`,
      [workspaceId, instanceId, status],
    );
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, $2, $5, jsonb_build_object('expectedVersion', $6::integer))`,
      [randomUUID(), workspaceId, instanceId, eventType, requestKey, expectedVersion],
    );
    return { status: 200, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function assignWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const assigneeUid = text(payload.assigneeUid, 160);
  const expectedVersion = version(payload.expectedVersion);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  if (!instanceId || !assigneeUid) throw new WorkflowError(400, 'validation', 'A workflow instance and assignee are required.');
  if (assigneeUid !== workspaceId) throw new WorkflowError(403, 'forbidden', 'Assignments are limited to the current workspace owner until membership is supported.');
  return transaction(pool, async (client) => {
    const instance = await client.query<{ current_stage_id: string; status: string; version: number }>(
      `select current_stage_id, status, version from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      if (replay.rows[0].event_type !== 'assigned' || replay.rows[0].payload.assigneeUid !== assigneeUid
        || Number(replay.rows[0].payload.expectedVersion) !== expectedVersion) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (instance.rows[0].status !== 'active') throw new WorkflowError(409, 'conflict', 'Only an active workflow can be assigned.');
    if (instance.rows[0].version !== expectedVersion) throw new WorkflowError(409, 'stale_version', 'The workflow changed. Reload it before trying again.');
    const run = await client.query<{ id: string }>(
      `select id from crm.workflow_stage_runs where workspace_id = $1 and workflow_instance_id = $2 and stage_definition_id = $3 and status = 'active' for update`,
      [workspaceId, instanceId, instance.rows[0].current_stage_id],
    );
    if (!run.rowCount) throw new WorkflowError(409, 'invalid_state', 'The active workflow stage run is missing.');
    await client.query(`update crm.workflow_assignments set status = 'ended', ended_at = now() where workspace_id = $1 and stage_run_id = $2 and status = 'active'`, [workspaceId, run.rows[0].id]);
    await client.query(
      `insert into crm.workflow_assignments (id, workspace_id, workflow_instance_id, stage_run_id, assignee_uid, assigned_by_uid)
       values ($1, $2, $3, $4, $2, $2)`,
      [randomUUID(), workspaceId, instanceId, run.rows[0].id],
    );
    await client.query(`update crm.workflow_instances set version = version + 1 where workspace_id = $1 and id = $2`, [workspaceId, instanceId]);
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'assigned', $2, $5, $6::jsonb)`,
      [randomUUID(), workspaceId, instanceId, run.rows[0].id, requestKey, JSON.stringify({ assigneeUid, expectedVersion })],
    );
    return { status: 200, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

async function reopenWorkflow(pool: Pool, workspaceId: string, payload: JsonRecord): Promise<DbApiResult> {
  const instanceId = text(payload.instanceId, 80);
  const targetStageKey = key(payload.targetStageKey);
  const expectedVersion = version(payload.expectedVersion);
  const requestKey = idempotencyKey(payload.idempotencyKey);
  if (!instanceId) throw new WorkflowError(400, 'validation', 'A workflow instance id is required.');
  return transaction(pool, async (client) => {
    const instance = await client.query<{ template_version_id: string; status: string; version: number }>(
      `select template_version_id, status, version from crm.workflow_instances where workspace_id = $1 and id = $2 for update`,
      [workspaceId, instanceId],
    );
    if (!instance.rowCount) throw new WorkflowError(404, 'not_found', 'Workflow instance not found.');
    const replay = await client.query<{ event_type: string; payload: JsonRecord }>(
      `select event_type, payload from crm.workflow_events where workspace_id = $1 and workflow_instance_id = $2 and idempotency_key = $3`,
      [workspaceId, instanceId, requestKey],
    );
    if (replay.rowCount) {
      if (replay.rows[0].event_type !== 'reopened' || replay.rows[0].payload.targetStageKey !== targetStageKey
        || Number(replay.rows[0].payload.expectedVersion) !== expectedVersion) {
        throw new WorkflowError(409, 'idempotency_conflict', 'This idempotency key was already used for a different workflow request.');
      }
      return { status: 200, body: { idempotent: true, instance: await instanceSnapshot(client, workspaceId, instanceId) } };
    }
    if (!['completed', 'cancelled'].includes(instance.rows[0].status)) throw new WorkflowError(409, 'conflict', 'Only a completed or cancelled workflow can be reopened.');
    if (instance.rows[0].version !== expectedVersion) throw new WorkflowError(409, 'stale_version', 'The workflow changed. Reload it before trying again.');
    const target = await client.query<{ id: string }>(
      `select id from crm.workflow_stage_definitions where workspace_id = $1 and template_version_id = $2 and stage_key = $3`,
      [workspaceId, instance.rows[0].template_version_id, targetStageKey],
    );
    if (!target.rowCount) throw new WorkflowError(400, 'invalid_stage', 'The requested reopen stage is not part of the pinned template version.');
    const runNoResult = await client.query<{ next_no: number }>(
      `select coalesce(max(run_no), 0) + 1 as next_no from crm.workflow_stage_runs where workspace_id = $1 and workflow_instance_id = $2`,
      [workspaceId, instanceId],
    );
    const stageRunId = randomUUID();
    await client.query(
      `insert into crm.workflow_stage_runs (id, workspace_id, workflow_instance_id, template_version_id, stage_definition_id, run_no, entered_by_uid)
       values ($1, $2, $3, $4, $5, $6, $2)`,
      [stageRunId, workspaceId, instanceId, instance.rows[0].template_version_id, target.rows[0].id, runNoResult.rows[0].next_no],
    );
    await client.query(
      `insert into crm.workflow_assignments (id, workspace_id, workflow_instance_id, stage_run_id, assignee_uid, assigned_by_uid)
       values ($1, $2, $3, $4, $2, $2)`,
      [randomUUID(), workspaceId, instanceId, stageRunId],
    );
    await client.query(
      `update crm.workflow_instances set current_stage_id = $3, status = 'active', completed_at = null, cancelled_at = null, paused_at = null, version = version + 1
        where workspace_id = $1 and id = $2`,
      [workspaceId, instanceId, target.rows[0].id],
    );
    await client.query(
      `insert into crm.workflow_events (id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, idempotency_key, payload)
       values ($1, $2, $3, $4, 'reopened', $2, $5, $6::jsonb)`,
      [randomUUID(), workspaceId, instanceId, stageRunId, requestKey, JSON.stringify({ targetStageKey, expectedVersion })],
    );
    return { status: 200, body: { instance: await instanceSnapshot(client, workspaceId, instanceId) } };
  });
}

/** The workflow actions that only read; every other action is a write and must pass the guard. */
const WORKFLOW_READ_ACTIONS = new Set(['workflow-template-list', 'workflow-instance-page', 'workflow-instance-get']);

export async function handleWorkflowAction(pool: Pool, workspaceId: string, action: string, payload: JsonRecord): Promise<DbApiResult> {
  // The demo workspace is read-only, and a workflow action can start work or move a record, so it
  // asks the shared guard first. The reads stay open.
  if (!WORKFLOW_READ_ACTIONS.has(action)) {
    const readOnly = await assertWritableWorkspace(workspaceId);
    if (readOnly) return readOnly;
  }
  try {
    switch (action) {
      case 'workflow-template-list':
        return await listTemplates(pool, workspaceId);
      case 'workflow-validation-template':
        return await seedValidationTemplate(pool, workspaceId);
      case 'workflow-template-create':
        return await createTemplate(pool, workspaceId, payload);
      case 'workflow-template-revise':
        return await reviseTemplate(pool, workspaceId, payload);
      case 'workflow-template-publish':
        return await publishTemplate(pool, workspaceId, payload);
      case 'workflow-start':
        return await startWorkflow(pool, workspaceId, payload);
      case 'workflow-transition':
        return await transitionWorkflow(pool, workspaceId, payload);
      case 'workflow-complete':
        return await completeWorkflow(pool, workspaceId, payload);
      case 'workflow-approval-request':
        return await requestApproval(pool, workspaceId, payload);
      case 'workflow-approval-decide':
        return await decideApproval(pool, workspaceId, payload);
      case 'workflow-control':
        return await controlWorkflow(pool, workspaceId, payload);
      case 'workflow-assignment-set':
        return await assignWorkflow(pool, workspaceId, payload);
      case 'workflow-reopen':
        return await reopenWorkflow(pool, workspaceId, payload);
      case 'workflow-instance-page':
        return await listInstances(pool, workspaceId, payload);
      case 'workflow-instance-get': {
        const instanceId = text(payload.instanceId, 80);
        if (!instanceId) throw new WorkflowError(400, 'validation', 'A workflow instance id is required.');
        return { status: 200, body: { instance: await instanceSnapshot(pool, workspaceId, instanceId) } };
      }
      default:
        return { status: 404, body: { code: 'not_found', error: 'Unknown workflow action.' } };
    }
  } catch (error) {
    if (error instanceof WorkflowError) return { status: error.status, body: { code: error.code, error: error.message } };
    console.error('Workflow action failed:', error instanceof Error ? error.name : 'unknown');
    return { status: 503, body: { code: 'unavailable', error: 'The workflow service is temporarily unavailable.' } };
  }
}
