import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('delivery projects and tenant boundaries (PostgreSQL)', () => {
  const wsA = `delivery-a-${randomUUID()}`;
  const wsB = `delivery-b-${randomUUID()}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let delivery: typeof import('./delivery');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    delivery = await import('./delivery');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, userA.email, wsB, userB.email]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('keeps partial edits and refuses milestones from another project or workspace', async () => {
    const created = await delivery.deliveryProjectSave(userA, { name: 'Project A', clientName: 'Client' });
    expect(created.status).toBe(200);
    const id = (created.body as { project: { id: string } }).project.id;
    const other = await delivery.deliveryProjectSave(userA, { name: 'Project B' });
    const otherId = (other.body as { project: { id: string } }).project.id;
    const milestone = await delivery.deliveryMilestoneSave(userA, { projectId: id, name: 'Milestone' });
    expect(milestone.status).toBe(200);
    const milestoneId = (milestone.body as { milestone: { id: string } }).milestone.id;
    expect((await delivery.deliveryDeliverableSave(userA, { projectId: otherId, milestoneId, name: 'Wrong' })).status).toBe(400);
    expect((await delivery.deliveryMilestoneSave(userB, { projectId: id, name: 'Wrong' })).status).toBe(404);
    expect((await delivery.deliveryProjectSave(userB, { id, name: 'Wrong' })).status).toBe(404);
    const edits = await Promise.all([
      delivery.deliveryProjectSave(userA, { id, clientName: 'Updated client' }),
      delivery.deliveryProjectSave(userA, { id, health: 'green' }),
    ]);
    expect(edits.map((edit) => edit.status)).toEqual([200, 200]);
    const row = await pool.query('select client_name, health from crm.delivery_projects where id = $1 and workspace_id = $2', [id, wsA]);
    expect(row.rows[0]).toMatchObject({ client_name: 'Updated client', health: 'green' });
    expect((await delivery.deliveryDeliverableSave(userA, { projectId: id, milestoneId, name: 'Document' })).status).toBe(200);
  });
});
