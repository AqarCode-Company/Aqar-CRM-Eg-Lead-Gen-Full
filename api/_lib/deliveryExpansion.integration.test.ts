import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('delivery expansion links (PostgreSQL)', () => {
  const workspace = `expansion-${randomUUID()}`;
  const company = randomUUID(), otherCompany = randomUUID(), sector = randomUUID();
  const original = randomUUID(), expansion = randomUUID(), other = randomUUID(), project = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let links: typeof import('./deliveryExpansion');

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    links = await import('./deliveryExpansion');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)', [workspace, `${workspace}@example.invalid`]);
    await pool.query(`insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level)
      values ($1,$2,'hotels','فنادق','Hotels','type')`, [sector, workspace]);
    await pool.query(`insert into crm.companies (id, workspace_id, name_en, sector_id, country_id)
      values ($1,$3,'Hotel',$4,'eg'),($2,$3,'Other',$4,'eg')`, [company, otherCompany, workspace, sector]);
    await pool.query(`insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id, status)
      values ($1,$4,$5,'Original','stage',$6,'won'), ($2,$4,$5,'Expansion','stage',$6,'open'),
             ($3,$4,$7,'Other','stage',$6,'open')`, [original, expansion, other, workspace, company, sector, otherCompany]);
    await pool.query(`insert into crm.delivery_projects
      (id, workspace_id, name, company_id, opportunity_id, status, created_by_uid)
      values ($1,$2,'Delivered',$3,$4,'delivered',$2)`, [project, workspace, company, original]);
  }, 60_000);

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = $1', [workspace]);
    await (await import('./db')).closeDbPool();
  }, 30_000);

  it('persists the same opportunity on both sides and preserves its company relationship', async () => {
    const user = { uid: workspace, emailVerified: true };
    expect((await links.deliveryExpansionLink(user, { projectId: project, opportunityId: original })).status).toBe(409);
    expect((await links.deliveryExpansionLink(user, { projectId: project, opportunityId: other })).status).toBe(409);
    const linked = await links.deliveryExpansionLink(user, { projectId: project, opportunityId: expansion });
    expect(linked.status).toBe(200);
    expect(await links.deliveryExpansions(workspace, project)).toEqual([{ id: expansion, title: 'Expansion', status: 'open' }]);
    const saved = await pool.query('select source_delivery_project_id from crm.opportunities where id = $1', [expansion]);
    expect(saved.rows[0].source_delivery_project_id).toBe(project);
    await expect(pool.query('update crm.opportunities set company_id = $1 where id = $2', [otherCompany, expansion])).rejects.toThrow();
    expect((await links.deliveryExpansionLink(user, { projectId: project, opportunityId: expansion, remove: true })).status).toBe(200);
    expect(await links.deliveryExpansions(workspace, project)).toEqual([]);
  });
});
