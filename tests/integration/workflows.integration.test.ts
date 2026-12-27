import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('workspace workflow foundation (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `workflow-${run}`;
  const otherWorkspace = `workflow-other-${run}`;
  let pool: ReturnType<typeof import('../../api/_lib/db').getDbPool>;
  let handle: typeof import('../../api/_lib/workflows').handleWorkflowAction;

  const call = (action: string, payload: Record<string, unknown>, workspaceId = workspace) => handle(pool, workspaceId, action, payload);

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('../../api/_lib/db');
    const workflows = await import('../../api/_lib/workflows');
    pool = db.getDbPool();
    handle = workflows.handleWorkflowAction;
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2), ($3, $3, $4)',
      [workspace, `${workspace}@example.invalid`, otherWorkspace, `${otherWorkspace}@example.invalid`],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[workspace, otherWorkspace]]);
      const db = await import('../../api/_lib/db');
      await db.closeDbPool();
    }
  });

  it('publishes a version, runs the validation template, records approval and completion, and replays requests safely', async () => {
    const seeded = await call('workflow-validation-template', {});
    expect(seeded.status).toBe(201);
    const seed = seeded.body as { templateId: string; versionId: string; status: string };
    expect(seed.status).toBe('published');

    const startKey = `start-${run}-001`;
    const started = await call('workflow-start', { templateVersionId: seed.versionId, title: 'Problem validation pilot', idempotencyKey: startKey });
    expect(started.status).toBe(201);
    const instance = (started.body as { instance: { id: string; version: number; currentStageKey: string } }).instance;
    expect(instance.currentStageKey).toBe('define-problem');
    // What the stage controls render: this stage's own inputs, and the edges that leave it.
    expect(instance).toMatchObject({
      approvalRequired: false,
      isTerminal: false,
      inputSchema: { problem_statement: { type: 'string', required: true } },
      transitions: [{ key: 'problem-defined', targetName: 'Collect evidence', requiredInputs: ['problem_statement'] }],
    });
    const duplicateStart = await call('workflow-start', { templateVersionId: seed.versionId, title: 'Problem validation pilot', idempotencyKey: startKey });
    expect((duplicateStart.body as { idempotent: boolean }).idempotent).toBe(true);

    expect((await call('workflow-instance-get', { instanceId: instance.id }, otherWorkspace)).status).toBe(404);
    expect((await call('workflow-assignment-set', {
      instanceId: instance.id, assigneeUid: `${workspace}-someone-else`, expectedVersion: 1, idempotencyKey: `assign-${run}-001`,
    })).status).toBe(403);

    const missingProblem = await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'problem-defined', expectedVersion: 1, idempotencyKey: `move-${run}-001`, inputs: {},
    });
    expect(missingProblem).toMatchObject({ status: 400, body: { code: 'validation' } });

    const problemMove = await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'problem-defined', expectedVersion: 1, idempotencyKey: `move-${run}-001`,
      inputs: { problem_statement: 'Teams cannot validate demand consistently.' },
    });
    expect(problemMove.status).toBe(200);
    expect((problemMove.body as { instance: { currentStageKey: string } }).instance.currentStageKey).toBe('collect-evidence');
    const duplicateMove = await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'problem-defined', expectedVersion: 1, idempotencyKey: `move-${run}-001`,
      inputs: { problem_statement: 'Teams cannot validate demand consistently.' },
    });
    expect((duplicateMove.body as { idempotent: boolean }).idempotent).toBe(true);

    const evidenceMove = await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'evidence-collected', expectedVersion: 2, idempotencyKey: `move-${run}-002`,
      inputs: { evidence_summary: 'Five interviews reported the same delay.', evidence_source: 'interviews.csv', observed_on: '2026-12-20' },
    });
    expect(evidenceMove.status).toBe(200);
    expect((evidenceMove.body as { instance: { currentStageKey: string } }).instance.currentStageKey).toBe('review-evidence');
    expect(await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'evidence-approved', expectedVersion: 3, idempotencyKey: `move-${run}-003`,
      inputs: { review_note: 'Evidence supports the problem statement.' },
    })).toMatchObject({ status: 409, body: { code: 'approval_required' } });

    expect(await call('workflow-approval-request', {
      instanceId: instance.id, idempotencyKey: `approval-${run}-001`, inputs: {},
    })).toMatchObject({ status: 400, body: { code: 'validation' } });
    // A space is not evidence: the required note is judged after trimming, the same way the
    // transition machine judges it.
    expect(await call('workflow-approval-request', {
      instanceId: instance.id, idempotencyKey: `approval-${run}-001`, inputs: { review_note: '   ' },
    })).toMatchObject({ status: 400, body: { code: 'validation' } });
    const request = await call('workflow-approval-request', {
      instanceId: instance.id, idempotencyKey: `approval-${run}-001`, inputs: { review_note: 'Evidence supports the problem statement.' },
    });
    expect(request.status).toBe(201);
    const approvalId = (request.body as { approvalId: string }).approvalId;
    expect((await call('workflow-approval-decide', {
      instanceId: instance.id, approvalId, decision: 'approved', note: 'Reviewed.', idempotencyKey: `decision-${run}-001`,
    })).status).toBe(200);
    const decisionReplay = await call('workflow-approval-decide', {
      instanceId: instance.id, approvalId, decision: 'approved', note: 'Reviewed.', idempotencyKey: `decision-${run}-001`,
    });
    expect((decisionReplay.body as { idempotent: boolean }).idempotent).toBe(true);

    const decisionMove = await call('workflow-transition', {
      instanceId: instance.id, transitionKey: 'evidence-approved', expectedVersion: 3, idempotencyKey: `move-${run}-003`,
      inputs: { review_note: 'Evidence supports the problem statement.' },
    });
    expect(decisionMove.status).toBe(200);
    const completed = await call('workflow-complete', {
      instanceId: instance.id, expectedVersion: 4, idempotencyKey: `complete-${run}-001`,
      inputs: { decision: 'validated', rationale: 'The interview evidence supports the problem.' },
    });
    expect(completed.status).toBe(200);
    expect((completed.body as { instance: { status: string } }).instance.status).toBe('completed');
    const completionReplay = await call('workflow-complete', {
      instanceId: instance.id, expectedVersion: 4, idempotencyKey: `complete-${run}-001`,
      inputs: { decision: 'validated', rationale: 'The interview evidence supports the problem.' },
    });
    expect((completionReplay.body as { idempotent: boolean }).idempotent).toBe(true);

    const revised = await call('workflow-template-revise', { templateId: seed.templateId });
    expect(revised.status).toBe(201);
    const nextVersionId = (revised.body as { versionId: string }).versionId;
    expect((await call('workflow-template-publish', { versionId: nextVersionId })).status).toBe(200);
    expect(await call('workflow-template-publish', { versionId: seed.versionId })).toMatchObject({
      status: 409, body: { code: 'conflict' },
    });
    const pinned = await call('workflow-instance-get', { instanceId: instance.id });
    expect((pinned.body as { instance: { templateVersionId: string } }).instance.templateVersionId).toBe(seed.versionId);

    // The instance pins its version: deleting a template that owns a live instance is refused.
    await expect(pool.query(
      `delete from crm.workflow_templates where workspace_id = $1 and id = $2`,
      [workspace, seed.templateId],
    )).rejects.toThrow(/workflow_instances/i);
  });

  it('controls an active instance and permits an explicit audited reopen', async () => {
    const seeded = await call('workflow-validation-template', {});
    const versionId = (seeded.body as { versionId: string }).versionId;
    const started = await call('workflow-start', { templateVersionId: versionId, title: 'Control pilot', idempotencyKey: `start-${run}-002` });
    const instance = (started.body as { instance: { id: string; version: number } }).instance;
    const paused = await call('workflow-control', {
      instanceId: instance.id, operation: 'pause', expectedVersion: instance.version, idempotencyKey: `control-${run}-001`,
    });
    expect((paused.body as { instance: { status: string } }).instance.status).toBe('paused');
    const pausedVersion = (paused.body as { instance: { version: number } }).instance.version;
    const resumed = await call('workflow-control', {
      instanceId: instance.id, operation: 'resume', expectedVersion: pausedVersion, idempotencyKey: `control-${run}-002`,
    });
    const resumedInstance = (resumed.body as { instance: { version: number } }).instance;
    const cancelled = await call('workflow-control', {
      instanceId: instance.id, operation: 'cancel', expectedVersion: resumedInstance.version, idempotencyKey: `control-${run}-003`,
    });
    expect((cancelled.body as { instance: { status: string } }).instance.status).toBe('cancelled');
    const cancelledInstance = (cancelled.body as { instance: { version: number } }).instance;
    const reopened = await call('workflow-reopen', {
      instanceId: instance.id, targetStageKey: 'define-problem', expectedVersion: cancelledInstance.version, idempotencyKey: `reopen-${run}-001`,
    });
    expect((reopened.body as { instance: { status: string; currentStageKey: string } }).instance).toMatchObject({ status: 'active', currentStageKey: 'define-problem' });
  });

  it('allows only one concurrent transition from the same instance version', async () => {
    const seeded = await call('workflow-validation-template', {});
    const versionId = (seeded.body as { versionId: string }).versionId;
    const started = await call('workflow-start', { templateVersionId: versionId, title: 'Concurrency pilot', idempotencyKey: `start-${run}-003` });
    const instance = (started.body as { instance: { id: string } }).instance;
    const transition = (suffix: string) => call('workflow-transition', {
      instanceId: instance.id,
      transitionKey: 'problem-defined',
      expectedVersion: 1,
      idempotencyKey: `race-${run}-${suffix}`,
      inputs: { problem_statement: 'Two workers attempted to advance the same workflow.' },
    });
    const outcomes = await Promise.all([transition('a'), transition('b')]);
    expect(outcomes.filter((outcome) => outcome.status === 200)).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 409)).toHaveLength(1);
    const winner = outcomes.find((outcome) => outcome.status === 200)!;
    const snapshot = (winner.body as { instance: { runs: Array<{ status: string }>; events: Array<{ eventType: string }> } }).instance;
    expect(snapshot.runs.filter((stageRun) => stageRun.status === 'active')).toHaveLength(1);
    expect(snapshot.events.filter((event) => event.eventType === 'transitioned')).toHaveLength(1);
  });

  it('lists every started workflow by status, with the stage it waits in, for its own workspace only', async () => {
    const seed = (await call('workflow-validation-template', {})).body as { versionId: string };
    const start = async (title: string) => ((await call('workflow-start', {
      templateVersionId: seed.versionId, title, idempotencyKey: `list-${run}-${title}`,
    })).body as { instance: { id: string; version: number } }).instance;
    const kept = await start('kept-open');
    const dropped = await start('dropped-one');
    await call('workflow-control', {
      instanceId: dropped.id, operation: 'cancel', expectedVersion: dropped.version, idempotencyKey: `cancel-${run}-01`,
    });

    const list = async (payload: Record<string, unknown>, workspaceId = workspace) =>
      (await call('workflow-instance-page', payload, workspaceId)).body as {
        instances: Array<Record<string, unknown>>; hasMore: boolean; counts: Record<string, number>;
      };
    const open = await list({});
    expect(open.instances).toContainEqual(expect.objectContaining({
      id: kept.id, title: 'kept-open', status: 'active', stageName: expect.any(String), awaitingApproval: false,
    }));
    expect(open.instances.map((item) => item.id)).not.toContain(dropped.id);
    expect((await list({ status: 'cancelled' })).instances.map((item) => item.id)).toContain(dropped.id);
    expect(await list({ status: 'all', limit: 1 })).toMatchObject({ hasMore: true, instances: [expect.anything()] });
    expect(open.counts.cancelled).toBeGreaterThanOrEqual(1);
    expect(await list({ status: 'all' }, otherWorkspace)).toEqual({ instances: [], hasMore: false, counts: {} });
    expect((await call('workflow-instance-page', { status: 'lost' })).status).toBe(400);
  });
});

/**
 * The published-version rule is enforced by the shape of the code, not by a trigger: nothing in
 * `workflows.ts` updates or deletes a stage definition, a transition rule or a published version,
 * and the only write to a version row is the draft-to-published flip that refuses anything whose
 * status is not `draft`. That is the whole guarantee, so it is asserted here. A handler added later
 * that edits a published version's stages fails this test instead of quietly changing the contract
 * its running instances were started from. There is deliberately no database trigger behind it:
 * the schema keeps zero triggers and zero stored functions.
 */
describe('workflow definition immutability by construction', () => {
  const source = readFileSync(new URL('../../api/_lib/workflows.ts', import.meta.url), 'utf8');

  it('touches the definition tables with update or delete only through the publish statement', () => {
    const writes = [...source.matchAll(
      /\b(?:update|delete\s+from)\s+crm\.(?:workflow_template_versions|workflow_stage_definitions|workflow_transition_rules)\b[^`]*/gi,
    )].map((match) => match[0].replace(/\s+/g, ' ').trim());
    expect(writes).toEqual([
      "update crm.workflow_template_versions set status = 'published', published_at = now() where workspace_id = $1 and id = $2",
    ]);
  });

  it('publishes only a version whose status is still draft', () => {
    expect(source).toMatch(/if \(versionRow\.rows\[0\]\.status !== 'draft'\)/);
  });
});
