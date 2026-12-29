import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('proposal upsell context (PostgreSQL)', () => {
  const ws = `upsell-${randomUUID()}`, other = `upsell-${randomUUID()}`, company = `${ws}-company`;
  const proposal = randomUUID(), second = randomUUID(), draft = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)', [ws,ws+'@example.invalid',other,other+'@example.invalid']);
    await pool.query("insert into crm.sectors (id,workspace_id,code,name_ar,name_en) values ($1,$2,'sector','قطاع','Sector')", [ws+'-sector',ws]);
    await pool.query("insert into crm.countries (id,workspace_id,code,name_ar,name_en,currency) values ($1,$2,'EG','مصر','Egypt','EGP')", [ws+'-country',ws]);
    await pool.query("insert into crm.companies (id,workspace_id,name_en,sector_id,country_id) values ($1,$2,'Client',$3,$4)", [company,ws,ws+'-sector',ws+'-country']);
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,company_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
       discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$4,$5,'Client','start',array['one'],0,'EGP','en','none',1000,0,1000,14,'{}',$4,'accepted',$1,now(),now()),
      ($2,$4,$5,'Client','start',array['two'],0,'EGP','en','none',1000,0,1000,14,'{}',$4,'accepted',$2,now(),now()),
      ($3,$4,$5,'Client','start',array['draft-only'],0,'EGP','en','none',1000,0,1000,14,'{}',$4,'draft',null,null,null)`, [proposal,second,draft,ws,company]);
  });
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws,other]]);
      await (await import('./db')).closeDbPool();
    }
  });
  it('includes accepted choices for the same company and rejects other workspaces and drafts', async () => {
    const read = (id: string, uid = ws) => commercial.commercialProposalsPage({ uid, emailVerified: true }, { upsellProposalId: id });
    expect(await read(proposal)).toMatchObject({ status: 200, body: { companyId: company, includedAddonIds: expect.arrayContaining(['one','two']) } });
    const result = await read(proposal);
    expect((result.body as { includedAddonIds: string[] }).includedAddonIds).not.toContain('draft-only');
    expect((await read(proposal, other)).status).toBe(404);
    expect((await read(draft)).status).toBe(409);
  });
});
