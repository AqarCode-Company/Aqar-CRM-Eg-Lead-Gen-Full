import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('workflow definitions (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `workflow-ws-a-${run}`;
  const wsB = `workflow-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let workflows: typeof import('./workflows');
  let templateId = '';
  let versionOne = '';

  const graph = {
    key: `idea-validation-${run}`,
    name: 'Idea validation',
    stages: [
      { key: 'start', name: 'Start', kind: 'start' },
      { key: 'review', name: 'Review', kind: 'approval' },
      { key: 'done', name: 'Done', kind: 'terminal' },
    ],
    transitions: [
      { name: 'submit', from: 'start', to: 'review', requiredFields: ['title'] },
      { name: 'approve', from: 'review', to: 'done', requiresApproval: true },
    ],
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    workflows = await import('./workflows');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, `${wsA}@example.invalid`, wsB, `${wsB}@example.invalid`],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('refuses an invalid graph before storing it', async () => {
    const result = await workflows.workflowTemplateSave(userA, {
      ...graph,
      // Two start stages: every transition still resolves, but the graph rule fails.
      stages: [...graph.stages, { key: 'second-start', name: 'Second', kind: 'start' }],
    });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('invalid_template');
  });

  it('stores a template as a draft version', async () => {
    const saved = await workflows.workflowTemplateSave(userA, graph);
    expect(saved.status).toBe(200);
    const body = saved.body as {
      template: { id: string; status: string };
      version: { id: string; status: string; versionNumber: number };
      stages: unknown[];
      transitions: unknown[];
    };
    templateId = body.template.id;
    versionOne = body.version.id;
    expect(body.template.status).toBe('draft');
    expect(body.version).toMatchObject({ status: 'draft', versionNumber: 1 });
    expect(body.stages).toHaveLength(3);
    expect(body.transitions).toHaveLength(2);
  });

  it('never reads or edits another workspace template', async () => {
    expect((await workflows.workflowTemplateGet(userB, { id: templateId })).status).toBe(404);
    expect((await workflows.workflowTemplateSave(userB, { ...graph, id: templateId, name: 'hijack' })).status).toBe(404);
    const listed = await workflows.workflowTemplates(userB);
    expect((listed.body as { templates: unknown[] }).templates).toHaveLength(0);
  });

  it('publishes once and keeps the published version immutable', async () => {
    expect((await workflows.workflowTemplatePublish(userA, { versionId: versionOne })).status).toBe(200);
    expect((await workflows.workflowTemplatePublish(userA, { versionId: versionOne })).status).toBe(409);

    const edit = await workflows.workflowTemplateSave(userA, { ...graph, id: templateId, versionId: versionOne, name: 'Edited' });
    expect(edit.status).toBe(409);
    expect((edit.body as { code: string }).code).toBe('version_immutable');
  });

  it('opens a new draft after publishing', async () => {
    const saved = await workflows.workflowTemplateSave(userA, { ...graph, id: templateId, name: 'Idea validation v2' });
    expect(saved.status).toBe(200);
    const body = saved.body as { version: { id: string; versionNumber: number; status: string } };
    expect(body.version).toMatchObject({ versionNumber: 2, status: 'draft' });
    expect(body.version.id).not.toBe(versionOne);
  });
});
