import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('market performance (PostgreSQL)', () => {
  const ws = `market-${randomUUID()}`, other = `market-${randomUUID()}`;
  const business = randomUUID(), niche = randomUUID(), hotels = randomUUID(), clinics = randomUUID();
  const company = randomUUID(), won = randomUUID(), lost = randomUUID(), open = randomUUID();
  const project = randomUUID(), proposal = randomUUID(), contract = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let report: typeof import('./marketPerformance');

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    report = await import('./marketPerformance');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [ws, `${ws}@example.invalid`, other, `${other}@example.invalid`]);
    await pool.query(`insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values
      ($1,$5,'business','ضيافة','Hospitality','business',null), ($2,$5,'niche','إقامة','Lodging','niche',$1),
      ($3,$5,'hotels','فنادق','Hotels','type',$2), ($4,$5,'clinics','عيادات','Clinics','type',null)`,
      [business, niche, hotels, clinics, ws]);
    await pool.query(`insert into crm.companies (id, workspace_id, name_en, sector_id, country_id)
      values ($1,$2,'Hotel',$3,'eg')`, [company, ws, hotels]);
    await pool.query(`insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id, status, is_deleted)
      values ($1,$4,$5,'Won','stage',$6,'won',false), ($2,$4,$5,'Lost','stage',$6,'lost',false),
             ($3,$4,$5,'Open','stage',$6,'open',false), ($7,$4,$5,'Deleted','stage',$6,'won',true)`,
      [won, lost, open, ws, company, hotels, randomUUID()]);
    await pool.query(`insert into crm.delivery_projects (id, workspace_id, name, company_id, opportunity_id, created_by_uid)
      values ($1,$2,'Delivery',$3,$4,$2)`, [project, ws, company, won]);
    await pool.query(`insert into crm.commercial_proposals
      (id, workspace_id, client_name, company_id, opportunity_id, tier_id, addon_ids, extra_pages, currency, language,
       discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at, decided_at)
      values ($1,$2,'Hotel',$3,$4,'start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`,
      [proposal, ws, company, won]);
    await pool.query(`insert into crm.commercial_contracts (workspace_id,id,proposal_id,status,current_version)
      values ($1,$2,$3,'active',1)`, [ws, contract, proposal]);
    await pool.query(`insert into crm.commercial_contract_versions
      (workspace_id,contract_id,version,scope_text,terms_text,amount_piasters,accepted_at)
      values ($1,$2,1,'Scope','Terms',120000,now())`, [ws, contract]);
    await pool.query(`insert into crm.contract_recurring_terms
      (workspace_id,contract_id,version,cadence,amount_piasters,starts_on,service_description,acceptance_reference,recorded_by)
      values ($1,$2,1,'yearly',24000,'2000-01-01','Support','accepted',$1)`, [ws, contract]);
    const delivery = await import('./delivery');
    const commercial = await import('./commercialProposals');
    expect((await delivery.deliveryProjectSave({ uid: ws, emailVerified: true }, { costEntry: {
      projectId: project, amount: '125.50', reference: 'cost', description: 'Hosting',
    } })).status).toBe(200);
    expect((await commercial.commercialProposalSave({ uid: ws, emailVerified: true }, { collectionEntry: {
      proposalId: proposal, kind: 'collection', amount: '500', reference: 'payment',
    } })).status).toBe(200);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
    await (await import('./db')).closeDbPool();
  });

  it('uses the recorded sector, closed-deal denominator and the delivery contribution', async () => {
    const rows = await report.marketPerformance(pool, ws, { market: business, place: 'eg' });
    expect(rows).toEqual([expect.objectContaining({ sectorId: hotels, opportunities: 3, won: 1, lost: 1,
      winRate: 0.5, projects: 1, attributedProjects: 1, collectedPiasters: 50000, contributionPiasters: 37450,
      contractedProjects: 1, contractValuePiasters: 120000, recurringTermProjects: 1, monthlyRecurringPiasters: 2000 })]);
    expect(await report.marketPerformance(pool, ws, { market: clinics })).toEqual([]);
    expect(await report.marketPerformance(pool, other, {})).toEqual([]);
    expect(await report.marketPerformance(pool, ws, { place: 'elsewhere' })).toEqual([]);
  });

  it('does not assign financial totals when accepted proposals are ambiguous', async () => {
    const duplicate = randomUUID();
    await pool.query(`insert into crm.commercial_proposals
      (id, workspace_id, client_name, company_id, opportunity_id, tier_id, addon_ids, extra_pages, currency, language,
       discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at, decided_at)
      values ($1,$2,'Hotel',$3,$4,'start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`,
      [duplicate, ws, company, won]);
    try {
      expect(await report.marketPerformance(pool, ws, {})).toEqual([expect.objectContaining({
        projects: 1, attributedProjects: 0, collectedPiasters: 0, contributionPiasters: 0,
        contractedProjects: 0, contractValuePiasters: 0, recurringTermProjects: 0, monthlyRecurringPiasters: 0,
      })]);
    } finally {
      await pool.query('delete from crm.commercial_proposals where workspace_id = $1 and id = $2', [ws, duplicate]);
    }
  });
});
