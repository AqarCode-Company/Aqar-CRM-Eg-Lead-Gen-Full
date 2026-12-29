import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('project costs across delivery and commercial (PostgreSQL)', () => {
  const workspace = `cost-${randomUUID()}`, other = `cost-${randomUUID()}`;
  const user = { uid: workspace, emailVerified: true }, stranger = { uid: other, emailVerified: true };
  const company = randomUUID(), opportunity = randomUUID(), proposal = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let delivery: typeof import('./delivery');
  let commercial: typeof import('./commercialProposals');
  let project = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    delivery = await import('./delivery');
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [workspace, workspace + '@example.invalid', other, other + '@example.invalid']);
    await pool.query("insert into crm.companies (id, workspace_id, name_en, sector_id, country_id) values ($1,$2,'Client','sector','eg')", [company, workspace]);
    await pool.query("insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id) values ($1,$2,$3,'Deal','stage','sector')", [opportunity, workspace, company]);
    await pool.query(`insert into crm.commercial_proposals
      (id, workspace_id, client_name, company_id, opportunity_id, tier_id, addon_ids, extra_pages, currency, language,
       discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at, decided_at)
      values ($1,$2,'Client',$3,$4,'start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`,
      [proposal, workspace, company, opportunity]);
    const created = await delivery.deliveryProjectSave(user, { name: 'Delivery' });
    project = (created.body as { project: { id: string } }).project.id;
    expect((await delivery.deliveryProjectLink(user, { id: project, companyId: company, opportunityId: opportunity })).status).toBe(200);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[workspace, other]]);
      await (await import('./db')).closeDbPool();
    }
  });

  const cost = (input: Record<string, unknown>) => delivery.deliveryProjectSave(user, { costEntry: { projectId: project, ...input } });

  it('propagates costs and collections to both views, with tenant isolation and immutable reversals', async () => {
    const entry = await cost({ amount: '125.50', reference: 'cost-1', description: 'Hosting', category: 'infrastructure' });
    expect(entry.status).toBe(200);
    const id = (entry.body as { entry: { id: string } }).entry.id;
    expect((await cost({ amount: '125.50', reference: 'cost-1', description: 'Hosting', category: 'infrastructure' })).body).toMatchObject({ entry: { id } });
    expect((await delivery.deliveryProjectSave(stranger, { costEntry: { projectId: project, amount: '1', reference: 'x', description: 'x' } })).status).toBe(404);
    expect((await delivery.deliveryProjectGet(stranger, { id: project })).status).toBe(404);
    expect((await commercial.commercialProposalSave(user, { collectionEntry: {
      proposalId: proposal, kind: 'collection', amount: '500.00', reference: 'payment-1',
    } })).status).toBe(200);
    const read = await delivery.deliveryProjectGet(user, { id: project });
    const report = { projectId: project, proposalId: proposal, costPiasters: 12550, netCollectedPiasters: 50000, contributionPiasters: 37450 };
    expect(read.body).toMatchObject({ costLedger: { profitability: report } });
    expect(read.body).toMatchObject({ costLedger: { categories: [{ category: 'infrastructure', amountPiasters: 12550 }] } });
    expect((await commercial.commercialProposalGet(user, { id: proposal })).body).toMatchObject({ proposal: { profitability: report } });
    const partner = randomUUID();
    await pool.query("insert into crm.commercial_partners (workspace_id,id,name,commission_bps) values ($1,$2,'Partner',1000)", [workspace, partner]);
    await pool.query("insert into crm.proposal_partner_attributions (workspace_id,proposal_id,partner_id,partner_name,commission_bps,attributed_at) values ($1,$2,$3,'Partner',1000,now())", [workspace, proposal, partner]);
    expect((await commercial.commercialProposalSave(user, { collectionEntry: {
      proposalId: proposal, kind: 'refund', amount: '100.00', reference: 'refund-1',
    } })).status).toBe(200);
    expect((await commercial.commercialProposalGet(user, { id: proposal })).body).toMatchObject({ proposal: { profitability: {
      netCollectedPiasters: 40000, commissionPiasters: 4000, contributionPiasters: 23450,
    } } });
    const reversed = await Promise.all(['reverse-a', 'reverse-b'].map((reference) => cost({ reversesId: id, reference, description: 'Correction' })));
    expect(reversed.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body)
      .toMatchObject({ costLedger: { categories: [{ category: 'infrastructure', amountPiasters: 0 }] } });
    expect((await delivery.deliveryProjectGet(user, { id: project })).body)
      .toMatchObject({ costLedger: { profitability: { costPiasters: 0, contributionPiasters: 36000 } } });
    const save = (body: unknown) => commercial.commercialProposalSave(user, body);
    expect((await save({ contractEntry: { proposalId: proposal, operation: 'create', scope: 'Support', terms: 'Terms', reference: 'signed' } })).status).toBe(200);
    expect((await save({ recurringEntry: { proposalId: proposal, version: 1, cadence: 'monthly', amount: '100',
      startsOn: '2000-01-01', description: 'Support', reference: 'signed' } })).status).toBe(200);
    const issued = await save({ recurringInvoiceEntry: { proposalId: proposal, operation: 'issue', version: 1, periodIndex: 0 } });
    const invoiceId = (issued.body as { invoices: Array<{ id: string }> }).invoices[0]!.id;
    expect((await save({ recurringInvoiceEntry: { proposalId: proposal, operation: 'entry', invoiceId,
      kind: 'collection', amount: '50', reference: 'recurring-paid' } })).status).toBe(200);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body).toMatchObject({ costLedger: { profitability: {
      netCollectedPiasters: 40000, recurringCollectedPiasters: 5000, commissionPiasters: 4000, contributionPiasters: 41000,
    } } });
  });

  it('withholds attribution when multiple accepted proposals share the opportunity', async () => {
    await pool.query(`insert into crm.commercial_proposals
      (id, workspace_id, client_name, company_id, opportunity_id, tier_id, addon_ids, extra_pages, currency, language,
       discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at, decided_at)
      select $1, workspace_id, client_name, company_id, opportunity_id, tier_id, addon_ids, extra_pages, currency, language,
       discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, $1, issued_at, decided_at
      from crm.commercial_proposals where workspace_id = $2 and id = $3`, [randomUUID(), workspace, proposal]);
    expect((await delivery.deliveryProjectGet(user, { id: project })).body)
      .toMatchObject({ costLedger: { profitability: { proposalId: null, contributionPiasters: null } } });
    expect((await commercial.commercialProposalGet(user, { id: proposal })).body).toMatchObject({ proposal: { profitability: null } });
  });
});
