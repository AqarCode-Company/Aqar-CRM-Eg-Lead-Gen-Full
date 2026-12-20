import { randomUUID } from 'node:crypto';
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
});
