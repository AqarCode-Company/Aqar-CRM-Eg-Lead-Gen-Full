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

  /** A project linked to a company and an opportunity of workspace A, and a reader for its links. */
  async function linkedProject() {
    const companyId = `company-${randomUUID()}`;
    const opportunityId = `opportunity-${randomUUID()}`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_en, sector_id, country_id) values ($1, $2, 'Client', 'sector', 'eg')`,
      [companyId, wsA],
    );
    await pool.query(
      `insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id)
       values ($1, $2, $3, 'Deal', 'stage', 'sector')`,
      [opportunityId, wsA, companyId],
    );
    const created = await delivery.deliveryProjectSave(userA, { name: 'Linked project' });
    const id = (created.body as { project: { id: string } }).project.id;
    expect((await delivery.deliveryProjectLink(userA, { id, companyId, opportunityId })).status).toBe(200);
    const links = async () => {
      const read = await delivery.deliveryProjectGet(userA, { id });
      expect(read.status).toBe(200);
      return (read.body as { project: { companyId: string | null; opportunityId: string | null } }).project;
    };
    return { id, companyId, opportunityId, links };
  }

  it('returns the ids of the saved links, and refuses another workspace', async () => {
    const { id, companyId, opportunityId, links } = await linkedProject();
    expect(await links()).toMatchObject({
      companyId,
      companyName: 'Client',
      opportunityId,
      opportunityName: 'Deal',
    });
    expect((await delivery.deliveryProjectGet(userB, { id })).status).toBe(404);
    expect((await delivery.deliveryProjectLink(userA, { id, companyId: '' })).status).toBe(200);
    expect(await links()).toMatchObject({ companyId: null, opportunityId });
  });

  it('clears only the link when the linked company or opportunity is hard-deleted', async () => {
    const { id, companyId, opportunityId, links } = await linkedProject();
    // The application archives both records; the foreign key alone decides this outcome.
    await pool.query('delete from crm.opportunities where id = $1 and workspace_id = $2', [opportunityId, wsA]);
    expect(await links()).toMatchObject({ companyId, opportunityId: null });
    await pool.query('delete from crm.companies where id = $1 and workspace_id = $2', [companyId, wsA]);
    expect(await links()).toMatchObject({ companyId: null, opportunityId: null });
    const row = await pool.query('select workspace_id from crm.delivery_projects where id = $1', [id]);
    expect(row.rows[0]).toEqual({ workspace_id: wsA });
  });
});
