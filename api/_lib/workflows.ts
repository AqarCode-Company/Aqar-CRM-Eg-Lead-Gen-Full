/**
 * Workflow definitions: templates, versions, stages and named transitions.
 *
 * The decision core is `workflowMachine.ts` (pure). This module persists definitions, enforces
 * workspace scope, keeps published versions immutable and validates a graph before it is
 * published. Runtime execution (instances, approvals, events) is a later slice.
 * See docs/domain/workflow-engine.md.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { validateTemplate, type StageDefinition, type TransitionRule } from './workflowMachine.js';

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

const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;

interface TemplateRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: string;
  updated_at: Date;
  version_id?: string | null;
  version_number?: number | null;
  version_status?: string | null;
}

interface VersionRow {
  id: string;
  version_number: number;
  status: string;
  published_at: Date | null;
  created_at: Date;
}

interface StageRow {
  id: string;
  key: string;
  name: string;
  kind: string;
  position: number;
  required_fields: string[];
}

interface TransitionRow {
  id: string;
  name: string;
  from_stage_id: string;
  to_stage_id: string;
  requires_approval: boolean;
  required_fields: string[];
}

function toTemplate(row: TemplateRow) {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    status: row.status,
    updatedAt: row.updated_at,
    latestVersion: row.version_id
      ? { id: row.version_id, versionNumber: row.version_number, status: row.version_status }
      : null,
  };
}

function toVersion(row: VersionRow) {
  return {
    id: row.id,
    versionNumber: row.version_number,
    status: row.status,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

export async function workflowTemplates(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query<TemplateRow>(
    `select t.id, t.key, t.name, t.description, t.status, t.updated_at,
            v.id as version_id, v.version_number, v.status as version_status
       from crm.workflow_templates t
       left join lateral (
         select id, version_number, status
           from crm.workflow_template_versions
          where template_id = t.id and workspace_id = t.workspace_id
          order by version_number desc
          limit 1
       ) v on true
      where t.workspace_id = $1
      order by t.updated_at desc`,
    [user.uid],
  );
  return { status: 200, body: { templates: result.rows.map(toTemplate) } };
}

export async function workflowTemplateGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which template?', 'no_id');
  const pool = getDbPool();

  const template = await pool.query<TemplateRow>(
    `select id, key, name, description, status, updated_at
       from crm.workflow_templates where id = $1 and workspace_id = $2`,
    [id, user.uid],
  );
  if (!template.rows[0]) return fail(404, 'No such workflow template.', 'not_found');

  const versions = await pool.query<VersionRow>(
    `select id, version_number, status, published_at, created_at
       from crm.workflow_template_versions
      where template_id = $1 and workspace_id = $2
      order by version_number desc`,
    [id, user.uid],
  );

  const requestedVersionId = text(payload.versionId, 80);
  const version = requestedVersionId
    ? versions.rows.find((row) => row.id === requestedVersionId)
    : versions.rows[0];
  if (requestedVersionId && !version) return fail(404, 'No such version for this template.', 'version_not_found');

  let stages: StageRow[] = [];
  let transitions: TransitionRow[] = [];
  if (version) {
    const [stageRows, transitionRows] = await Promise.all([
      pool.query<StageRow>(
        `select id, key, name, kind, position, required_fields
           from crm.workflow_stage_definitions
          where workspace_id = $1 and version_id = $2
          order by position, key`,
        [user.uid, version.id],
      ),
      pool.query<TransitionRow>(
        `select id, name, from_stage_id, to_stage_id, requires_approval, required_fields
           from crm.workflow_transition_rules
          where workspace_id = $1 and version_id = $2
          order by name`,
        [user.uid, version.id],
      ),
    ]);
    stages = stageRows.rows;
    transitions = transitionRows.rows;
  }

  return {
    status: 200,
    body: {
      template: toTemplate(template.rows[0]),
      versions: versions.rows.map(toVersion),
      version: version ? toVersion(version) : null,
      stages: stages.map((stage) => ({
        id: stage.id,
        key: stage.key,
        name: stage.name,
        kind: stage.kind,
        position: stage.position,
        requiredFields: stage.required_fields ?? [],
      })),
      transitions: transitions.map((transition) => ({
        id: transition.id,
        name: transition.name,
        fromStageId: transition.from_stage_id,
        toStageId: transition.to_stage_id,
        requiresApproval: transition.requires_approval,
        requiredFields: transition.required_fields ?? [],
      })),
    },
  };
}

interface ParsedStage {
  id: string;
  key: string;
  name: string;
  kind: StageDefinition['kind'];
  position: number;
  requiredFields: string[];
}

interface ParsedTransition {
  id: string;
  name: string;
  from: string;
  to: string;
  requiresApproval: boolean;
  requiredFields: string[];
}

function parseDefinition(payload: Record<string, unknown>):
  | { ok: true; stages: ParsedStage[]; transitions: ParsedTransition[] }
  | { ok: false; result: DbApiResult } {
  const rawStages = Array.isArray(payload.stages) ? payload.stages : [];
  const rawTransitions = Array.isArray(payload.transitions) ? payload.transitions : [];
  if (rawStages.length === 0) return { ok: false, result: fail(400, 'A workflow needs at least one stage.', 'no_stages') };
  if (rawStages.length > 50) return { ok: false, result: fail(400, 'Too many stages.', 'too_many_stages') };
  if (rawTransitions.length > 200) return { ok: false, result: fail(400, 'Too many transitions.', 'too_many_transitions') };

  const stages: ParsedStage[] = [];
  const byKey = new Map<string, ParsedStage>();
  for (const entry of rawStages) {
    const stage = asRecord(entry);
    const key = text(stage.key, 64);
    const name = text(stage.name, 160);
    const kind = text(stage.kind, 20) as StageDefinition['kind'];
    if (!KEY_PATTERN.test(key) || !name) {
      return { ok: false, result: fail(400, 'Every stage needs a valid key and a name.', 'bad_stage') };
    }
    if (!['start', 'active', 'approval', 'terminal'].includes(kind)) {
      return { ok: false, result: fail(400, `Unknown stage kind for ${key}.`, 'bad_stage_kind') };
    }
    if (byKey.has(key)) return { ok: false, result: fail(400, `Stage key ${key} is repeated.`, 'duplicate_stage') };
    const requiredFields = Array.isArray(stage.requiredFields)
      ? stage.requiredFields.map((field) => text(field, 80)).filter(Boolean).slice(0, 40)
      : [];
    const parsed: ParsedStage = {
      id: randomUUID(),
      key,
      name,
      kind,
      position: Number.isFinite(Number(stage.position)) ? Math.trunc(Number(stage.position)) : stages.length,
      requiredFields,
    };
    stages.push(parsed);
    byKey.set(key, parsed);
  }

  const transitions: ParsedTransition[] = [];
  const names = new Set<string>();
  for (const entry of rawTransitions) {
    const transition = asRecord(entry);
    const name = text(transition.name, 64);
    const from = byKey.get(text(transition.from, 64));
    const to = byKey.get(text(transition.to, 64));
    if (!KEY_PATTERN.test(name) || !from || !to) {
      return { ok: false, result: fail(400, 'Every transition needs a valid name and two known stages.', 'bad_transition') };
    }
    if (names.has(name)) return { ok: false, result: fail(400, `Transition ${name} is repeated.`, 'duplicate_transition') };
    names.add(name);
    const requiredFields = Array.isArray(transition.requiredFields)
      ? transition.requiredFields.map((field) => text(field, 80)).filter(Boolean).slice(0, 40)
      : [];
    transitions.push({
      id: randomUUID(),
      name,
      from: from.id,
      to: to.id,
      requiresApproval: transition.requiresApproval === true,
      requiredFields,
    });
  }

  const problems = validateTemplate({
    stages: stages.map((stage) => ({ id: stage.id, key: stage.key, kind: stage.kind })),
    transitions: transitions.map(
      (transition): TransitionRule => ({
        name: transition.name,
        from: transition.from,
        to: transition.to,
        requiresApproval: transition.requiresApproval,
        guard: { requiredFields: transition.requiredFields },
      }),
    ),
  });
  if (problems.length) {
    return { ok: false, result: { status: 400, body: { code: 'invalid_template', error: 'The workflow graph is invalid.', problems } } };
  }
  return { ok: true, stages, transitions };
}

export async function workflowTemplateSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const key = text(payload.key, 64);
  const name = text(payload.name, 160);
  const description = text(payload.description, 2000) || null;
  const requestedVersionId = text(payload.versionId, 80);
  if (!name) return fail(400, 'A workflow name is required.', 'name_required');
  if (!id && !KEY_PATTERN.test(key)) return fail(400, 'A valid key is required.', 'key_required');

  const parsed = parseDefinition(payload);
  if (!parsed.ok) return parsed.result;

  const pool = getDbPool();
  const client = await pool.connect();
  let templateId = id;
  try {
    await client.query('begin');
    if (!templateId) {
      templateId = randomUUID();
      await client.query(
        `insert into crm.workflow_templates (id, workspace_id, key, name, description, created_by)
         values ($1, $2, $3, $4, $5, $6)`,
        [templateId, user.uid, key, name, description, user.email ?? user.uid],
      );
    } else {
      const existing = await client.query(
        `update crm.workflow_templates set name = $3, description = $4, updated_at = now()
          where id = $1 and workspace_id = $2 and status <> 'archived'
          returning id`,
        [templateId, user.uid, name, description],
      );
      if (!existing.rowCount) {
        await client.query('rollback');
        return fail(404, 'No such workflow template.', 'not_found');
      }
    }

    let versionId = requestedVersionId;
    if (versionId) {
      const version = await client.query<{ status: string }>(
        `select status from crm.workflow_template_versions
          where id = $1 and template_id = $2 and workspace_id = $3 for update`,
        [versionId, templateId, user.uid],
      );
      if (!version.rows[0]) {
        await client.query('rollback');
        return fail(404, 'No such version for this template.', 'version_not_found');
      }
      if (version.rows[0].status !== 'draft') {
        await client.query('rollback');
        return fail(409, 'A published version is immutable; create a new draft.', 'version_immutable');
      }
    } else {
      const draft = await client.query<{ id: string }>(
        `select id from crm.workflow_template_versions
          where template_id = $1 and workspace_id = $2 and status = 'draft' for update`,
        [templateId, user.uid],
      );
      if (draft.rows[0]) {
        versionId = draft.rows[0].id;
      } else {
        versionId = randomUUID();
        await client.query(
          `insert into crm.workflow_template_versions (id, workspace_id, template_id, version_number)
           select $1, $2, $3, coalesce(max(version_number), 0) + 1
             from crm.workflow_template_versions
            where template_id = $3 and workspace_id = $2`,
          [versionId, user.uid, templateId],
        );
      }
    }

    // A draft is replaced wholesale: it has no running instances, and published versions keep history.
    await client.query('delete from crm.workflow_transition_rules where workspace_id = $1 and version_id = $2', [user.uid, versionId]);
    await client.query('delete from crm.workflow_stage_definitions where workspace_id = $1 and version_id = $2', [user.uid, versionId]);
    for (const stage of parsed.stages) {
      await client.query(
        `insert into crm.workflow_stage_definitions
           (id, workspace_id, version_id, key, name, kind, position, required_fields)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [stage.id, user.uid, versionId, stage.key, stage.name, stage.kind, stage.position, JSON.stringify(stage.requiredFields)],
      );
    }
    for (const transition of parsed.transitions) {
      await client.query(
        `insert into crm.workflow_transition_rules
           (id, workspace_id, version_id, name, from_stage_id, to_stage_id, requires_approval, required_fields)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [transition.id, user.uid, versionId, transition.name, transition.from, transition.to, transition.requiresApproval, JSON.stringify(transition.requiredFields)],
      );
    }
    await client.query('update crm.workflow_template_versions set updated_at = now() where id = $1 and workspace_id = $2', [versionId, user.uid]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') {
      return fail(409, 'That workflow key already exists.', 'key_taken');
    }
    throw error;
  } finally {
    client.release();
  }
  return workflowTemplateGet(user, { id: templateId });
}

export async function workflowTemplatePublish(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const versionId = text(asRecord(body).versionId, 80);
  if (!versionId) return fail(400, 'Which version?', 'no_version');
  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const version = await client.query<{ id: string; template_id: string; status: string }>(
      `select id, template_id, status from crm.workflow_template_versions
        where id = $1 and workspace_id = $2 for update`,
      [versionId, user.uid],
    );
    const row = version.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such version.', 'not_found');
    }
    if (row.status !== 'draft') {
      await client.query('rollback');
      return fail(409, 'Only a draft version can be published.', 'not_draft');
    }

    const stages = await client.query<StageRow>(
      `select id, key, name, kind, position, required_fields
         from crm.workflow_stage_definitions where workspace_id = $1 and version_id = $2`,
      [user.uid, versionId],
    );
    const transitions = await client.query<TransitionRow>(
      `select id, name, from_stage_id, to_stage_id, requires_approval, required_fields
         from crm.workflow_transition_rules where workspace_id = $1 and version_id = $2`,
      [user.uid, versionId],
    );
    const problems = validateTemplate({
      stages: stages.rows.map((stage) => ({ id: stage.id, key: stage.key, kind: stage.kind as StageDefinition['kind'] })),
      transitions: transitions.rows.map(
        (transition): TransitionRule => ({
          name: transition.name,
          from: transition.from_stage_id,
          to: transition.to_stage_id,
          requiresApproval: transition.requires_approval,
          guard: { requiredFields: transition.required_fields ?? [] },
        }),
      ),
    });
    if (problems.length) {
      await client.query('rollback');
      return { status: 400, body: { code: 'invalid_template', error: 'The workflow graph is invalid.', problems } };
    }

    const published = await client.query(
      `update crm.workflow_template_versions
          set status = 'published', published_at = now(), published_by = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'draft'
        returning id`,
      [versionId, user.uid, user.email ?? user.uid],
    );
    if (!published.rowCount) {
      await client.query('rollback');
      return fail(409, 'The version changed while it was being published.', 'conflict');
    }
    await client.query(
      `update crm.workflow_templates set status = 'published', updated_at = now()
        where id = $1 and workspace_id = $2 and status <> 'archived'`,
      [row.template_id, user.uid],
    );
    await client.query(
      `insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
       values ($1, $2, 'user', $3, 'workflow_version_publish', 'workflow_version', $4, $5::jsonb, $6::jsonb, $7)`,
      [
        randomUUID(),
        user.uid,
        user.email ?? user.uid,
        versionId,
        JSON.stringify({ status: 'draft' }),
        JSON.stringify({ status: 'published', templateId: row.template_id }),
        ['status'],
      ],
    );
    await client.query('commit');
    return { status: 200, body: { id: versionId, status: 'published' } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
