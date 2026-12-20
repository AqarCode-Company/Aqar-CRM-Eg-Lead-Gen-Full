import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('workflow runtime (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `wf-run-a-${run}`;
  const wsB = `wf-run-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let workflows: typeof import('./workflows');
  let runtime: typeof import('./workflowRuntime');
  let versionId = '';
  let instanceId = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    workflows = await import('./workflows');
    runtime = await import('./workflowRuntime');

    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, `${wsA}@example.invalid`, wsB, `${wsB}@example.invalid`],
    );
    for (const ws of [wsA, wsB]) {
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1,$2,'test','اختبار','Test')`,
        [`${ws}-sec`, ws],
      );
      await pool.query(
        `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1,$2,'TST','اختبار','Test','TST')`,
        [`${ws}-cty`, ws],
      );
      await pool.query(
        `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id) values ($1,$2,'شركة',$3,$4)`,
        [`${ws}-co`, ws, `${ws}-sec`, `${ws}-cty`],
      );
      await pool.query(
        `insert into crm.opportunities (id, workspace_id, company_id, company_name, sector_id, title, stage_code)
         values ($1,$2,$3,'شركة',$4,'فرصة','new')`,
        [`${ws}-opp`, ws, `${ws}-co`, `${ws}-sec`],
      );
    }

    const saved = await workflows.workflowTemplateSave(userA, {
      key: `runtime-${run}`,
      name: 'Runtime validation',
      stages: [
        { key: 'start', name: 'Start', kind: 'start' },
        { key: 'review', name: 'Review', kind: 'approval' },
        { key: 'done', name: 'Done', kind: 'terminal' },
      ],
      transitions: [
        { name: 'submit', from: 'start', to: 'review', requiredFields: ['title'] },
        { name: 'approve', from: 'review', to: 'done', requiresApproval: true },
      ],
    });
    versionId = (saved.body as { version: { id: string } }).version.id;
    expect((await workflows.workflowTemplatePublish(userA, { versionId })).status).toBe(200);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('starts one running instance per template and subject, scoped to the workspace', async () => {
    const started = await runtime.workflowInstanceStart(userA, {
      versionId,
      subjectType: 'opportunity',
      subjectId: `${wsA}-opp`,
    });
    expect(started.status).toBe(200);
    const detail = started.body as {
      instance: { id: string; status: string };
      events: Array<{ type: string }>;
      currentStage: { kind: string };
    };
    instanceId = detail.instance.id;
    expect(detail.instance.status).toBe('running');
    expect(detail.currentStage.kind).toBe('start');
    expect(detail.events.map((event) => event.type)).toEqual(['started']);
    // The start stage is not an approval stage.
    expect((await runtime.workflowApprove(userA, { id: instanceId, decision: 'approved' })).status).toBe(409);

    const duplicate = await runtime.workflowInstanceStart(userA, {
      versionId,
      subjectType: 'opportunity',
      subjectId: `${wsA}-opp`,
    });
    expect(duplicate.status).toBe(409);

    expect((await runtime.workflowInstanceGet(userB, { id: instanceId })).status).toBe(404);
    const foreignSubject = await runtime.workflowInstanceStart(userB, {
      versionId,
      subjectType: 'opportunity',
      subjectId: `${wsA}-opp`,
    });
    expect(foreignSubject.status).toBe(404);
  });

  it('advances once, replays the same idempotency key and enforces the guard', async () => {
    const first = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'submit',
      idempotencyKey: 'k1',
      fields: { title: 'x' },
    });
    expect(first.status).toBe(200);
    expect((first.body as { replayed: boolean }).replayed).toBe(false);

    const replay = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'submit',
      idempotencyKey: 'k1',
      fields: { title: 'x' },
    });
    expect(replay.status).toBe(200);
    expect((replay.body as { replayed: boolean }).replayed).toBe(true);

    const again = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'submit',
      idempotencyKey: 'k2',
      fields: { title: 'x' },
    });
    expect(again.status).toBe(409);
  });

  it('requires a recorded approval to complete and records the terminal event', async () => {
    const withoutApproval = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'approve',
      idempotencyKey: 'k3',
    });
    expect(withoutApproval.status).toBe(409);

    // The caller cannot grant its own approval through the transition payload.
    const viaPayload = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'approve',
      idempotencyKey: 'k3b',
      approval: 'approved',
    });
    expect(viaPayload.status).toBe(409);

    // A foreign workspace cannot decide on this instance.
    expect((await runtime.workflowApprove(userB, { id: instanceId, decision: 'approved' })).status).toBe(404);

    expect((await runtime.workflowApprove(userA, { id: instanceId, decision: 'approved' })).status).toBe(200);
    // A later rejection replaces the decision and blocks the transition.
    expect((await runtime.workflowApprove(userA, { id: instanceId, decision: 'rejected', reason: 'no' })).status).toBe(200);
    const rejected = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'approve',
      idempotencyKey: 'k4',
    });
    expect(rejected.status).toBe(409);
    expect((rejected.body as { code: string }).code).toBe('approval_rejected');

    expect((await runtime.workflowApprove(userA, { id: instanceId, decision: 'approved' })).status).toBe(200);
    const done = await runtime.workflowTransition(userA, {
      id: instanceId,
      transition: 'approve',
      idempotencyKey: 'k5',
    });
    expect(done.status).toBe(200);
    expect((done.body as { completed: boolean }).completed).toBe(true);

    const detail = (await runtime.workflowInstanceGet(userA, { id: instanceId })).body as {
      instance: { status: string };
      events: Array<{ type: string }>;
      stageRuns: Array<{ status: string }>;
    };
    expect(detail.instance.status).toBe('completed');
    expect(detail.events.map((event) => event.type)).toEqual(['started', 'transitioned', 'completed']);
    expect(detail.stageRuns.every((stageRun) => stageRun.status === 'completed')).toBe(true);
  });

  it('cancels a running instance once', async () => {
    const started = await runtime.workflowInstanceStart(userA, {
      versionId,
      subjectType: 'opportunity',
      subjectId: `${wsA}-opp`,
    });
    const id = (started.body as { instance: { id: string } }).instance.id;
    expect((await runtime.workflowInstanceCancel(userA, { id })).status).toBe(200);
    expect((await runtime.workflowInstanceCancel(userA, { id })).status).toBe(409);
  });
});
