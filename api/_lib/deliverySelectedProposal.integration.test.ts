import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('selected delivery proposal (PostgreSQL)', () => {
  const ws = `handoff-${randomUUID()}`, other = `handoff-${randomUUID()}`;
  const company = randomUUID(), sector = randomUUID(), country = randomUUID(), opportunity = randomUUID(), project = randomUUID();
  const first = randomUUID(), second = randomUUID(), unrelated = randomUUID();
  const user = { uid: ws, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)',
      [ws, `${ws}@example.invalid`, other, `${other}@example.invalid`]);
    await pool.query(`insert into crm.sectors (id,workspace_id,code,name_ar,name_en) values ($1,$2,'hotel','فندق','Hotel')`, [sector, ws]);
    await pool.query(`insert into crm.countries (id,workspace_id,code,name_ar,name_en,currency) values ($1,$2,'EG','مصر','Egypt','EGP')`, [country, ws]);
    await pool.query(`insert into crm.companies (id,workspace_id,name_en,sector_id,country_id) values ($1,$2,'Hotel',$3,$4)`, [company, ws, sector, country]);
    await pool.query(`insert into crm.opportunities (id,workspace_id,company_id,sector_id,title,stage_code,status)
      values ($1,$2,$3,$4,'Booking','won','won')`, [opportunity, ws, company, sector]);
    await pool.query(`insert into crm.delivery_projects (id,workspace_id,name,company_id,opportunity_id,created_by_uid)
      values ($1,$2,'Delivery',$3,$4,$2)`, [project, ws, company, opportunity]);
    for (const id of [first, second, unrelated]) {
      await pool.query(`insert into crm.commercial_proposals
        (id,workspace_id,client_name,company_id,opportunity_id,tier_id,addon_ids,extra_pages,currency,language,
         discount_kind,subtotal_egp,discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
        values ($1,$2,'Hotel',$3,$4,'start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`,
        [id, ws, id === unrelated ? null : company, id === unrelated ? null : opportunity]);
    }
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
    await (await import('./db')).closeDbPool();
  });

  it('persists the chosen accepted proposal and uses it for scope and financial attribution', async () => {
    const delivery = await import('./delivery');
    const profitability = await import('./projectProfitability');
    expect((await delivery.deliveryProjectGet(user, { id: project })).body).toMatchObject({ delivers: { ambiguous: true } });
    expect((await delivery.deliveryProjectLink(user, { id: project, selectedProposalId: unrelated })).status).toBe(400);
    expect((await delivery.deliveryProjectLink({ uid: other, emailVerified: true }, { id: project, selectedProposalId: first })).status).toBe(404);
    expect((await delivery.deliveryProjectLink(user, { id: project, selectedProposalId: second })).status).toBe(200);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body).toMatchObject({
      delivers: { selectedProposalId: second, proposal: { id: second, status: 'accepted' } },
    });
    expect(await profitability.projectProfitability(pool, ws, project)).toMatchObject({ proposalId: second });
    const commercial = await import('./commercialProposals');
    expect((await commercial.commercialProposalGet(user, { id: second })).body).toMatchObject({ proposal: { deliveryProjectId: project } });
    expect((await commercial.commercialProposalGet(user, { id: first })).body).toMatchObject({ proposal: { deliveryProjectId: null } });
    expect((await commercial.commercialProposalSave(user, { id: second, linkOpportunity: true, opportunityId: null })).status).toBe(409);
    // Issuing a revision supersedes the old row. The selected scope remains the historical offer.
    await pool.query("update crm.commercial_proposals set status = 'superseded' where id = $1", [second]);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body).toMatchObject({
      delivers: { selectedProposalId: second, proposal: { id: second, status: 'superseded' } },
    });
    expect(await profitability.projectProfitability(pool, ws, project)).toMatchObject({ proposalId: second });
    await pool.query("update crm.commercial_proposals set status = 'accepted' where id = $1", [second]);
    expect((await delivery.deliveryProjectLink(user, { id: project, opportunityId: '' })).status).toBe(409);
    await expect(pool.query('update crm.delivery_projects set selected_proposal_id=$1 where id=$2', [unrelated, project]))
      .rejects.toMatchObject({ code: '23503' });
    expect((await delivery.deliveryProjectLink(user, { id: project, selectedProposalId: null })).status).toBe(200);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body).toMatchObject({ delivers: { ambiguous: true } });
  });
});
