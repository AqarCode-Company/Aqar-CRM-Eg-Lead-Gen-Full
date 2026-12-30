import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('delivery blueprint visibility (PostgreSQL)', () => {
  const workspace = `blueprint-${randomUUID()}`;
  const user = { uid: workspace, email: `${workspace}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [workspace, user.email]);
  }, 60000);
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = $1', [workspace]);
      await (await import('./db')).closeDbPool();
    }
  }, 60000);

  it('reads the linked blueprint and its current steps without copying milestones', async () => {
    const solutions = await import('./solutions');
    const plans = await import('./solutionBlueprint');
    const delivery = await import('./delivery');
    const id = (result: { status: number; body: unknown }, key: string) => {
      expect(result.status).toBe(200);
      return (result.body as Record<string, { id: string }>)[key].id;
    };
    const briefId = id(await solutions.solutionBriefSave(user, { title: 'Hotel website' }), 'brief');
    const blueprintId = id(await plans.solutionBlueprintSave(user, { briefId, summary: 'Website delivery' }), 'blueprint');
    const stepId = id(await plans.solutionBlueprintStepSave(user, { blueprintId, name: 'Discovery' }), 'step');
    const projectId = id(await delivery.deliveryProjectSave(user, { name: 'Hotel website' }), 'project');
    expect((await plans.solutionBlueprintSave(user, { id: blueprintId, handoffProjectId: projectId, status: 'handed_off' })).status).toBe(200);
    const detail = async () => (await delivery.deliveryProjectGet(user, { id: projectId })).body;
    expect(await detail()).toMatchObject({ blueprints: [{ id: blueprintId, briefId, steps: [{ id: stepId, name: 'Discovery' }] }], milestones: [] });
    expect((await plans.solutionBlueprintStepSave(user, { id: stepId, name: 'Scope discovery' })).status).toBe(200);
    expect(await detail()).toMatchObject({ blueprints: [{ id: blueprintId, steps: [{ id: stepId, name: 'Scope discovery' }] }], milestones: [] });
  }, 30000);
});
