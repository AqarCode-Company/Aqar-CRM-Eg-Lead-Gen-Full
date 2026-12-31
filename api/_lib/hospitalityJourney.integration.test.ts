import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// This journey creates and removes fixtures. Run it only against a disposable test database.
const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('hospitality business journey (PostgreSQL)', () => {
  const workspace = `hospitality-journey-${randomUUID()}`;
  const user = { uid: workspace, email: `${workspace}@example.invalid`, emailVerified: true };
  const company = randomUUID(), sector = randomUUID(), country = randomUUID();
  const opportunity = randomUUID(), expansion = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let projectId: string;
  let findingId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2)', [workspace, user.email]);
    await pool.query("insert into crm.sectors (id,workspace_id,code,name_ar,name_en) values ($1,$2,'hotel','فندق','Hotel')", [sector, workspace]);
    await pool.query("insert into crm.countries (id,workspace_id,code,name_ar,name_en,currency) values ($1,$2,'EG','مصر','Egypt','EGP')", [country, workspace]);
    await pool.query("insert into crm.companies (id,workspace_id,name_en,sector_id,country_id) values ($1,$2,'Test Hotel',$3,$4)", [company, workspace, sector, country]);
    await pool.query(`insert into crm.opportunities (id,workspace_id,company_id,sector_id,title,stage_code,status)
      values ($1,$3,$4,$5,'Booking','won','won'), ($2,$3,$4,$5,'Expansion','new','open')`,
    [opportunity, expansion, workspace, company, sector]);
    projectId = (await pool.query<{ id: string }>(
      "insert into crm.research_projects (workspace_id,title,created_by_uid,id) values ($1,'Hotel research',$1,$2) returning id", [workspace, randomUUID()])).rows[0].id;
    findingId = (await pool.query<{ id: string }>(
      "insert into crm.research_findings (workspace_id,project_id,body,created_by_uid,id) values ($1,$2,'Booking needs',$1,$3) returning id", [workspace, projectId, randomUUID()])).rows[0].id;
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = $1', [workspace]);
    await (await import('./db')).closeDbPool();
  });

  it('carries the same records from a finding through a proposal and delivery to expansion', async () => {
    const research = await import('./researchBriefLinks');
    const solution = await import('./solutionProvenance');
    const commercial = await import('./commercialProposals');
    const delivery = await import('./delivery');
    const expansions = await import('./deliveryExpansion');

    const created = await research.researchBriefLinks(user, { operation: 'create', findingId, title: 'Hotel booking solution' });
    expect(created.status).toBe(200);
    const { briefId } = created.body as { briefId: string };
    const price = Number((await pool.query("select price_egp from crm.website_pricing_plans where id='start'")).rows[0].price_egp);
    const saved = await commercial.commercialProposalSave(user, {
      clientName: 'Test Hotel', companyId: company, tierId: 'start', addonIds: [], extraPages: 0,
      quote: { currency: 'EGP', lines: [{ id: 'tier:start', label: 'موقع بداية', amount: price, kind: 'tier' }],
        subtotal: price, discount: null, total: price, monthlyTotal: 0, validityDays: 14, notes: [] },
    });
    expect(saved.status).toBe(200);
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    expect((await solution.solutionBriefLinkProposal(user, { briefId, proposalId })).status).toBe(200);
    expect((await commercial.commercialProposalSave(user, { id: proposalId, linkOpportunity: true, opportunityId: opportunity })).status).toBe(200);
    expect((await commercial.commercialProposalSave(user, { id: proposalId, internalApproval: true })).status).toBe(200);
    expect((await commercial.commercialProposalIssue(user, { id: proposalId })).status).toBe(200);
    expect((await commercial.commercialProposalDecide(user, { id: proposalId, decision: 'accepted' })).status).toBe(200);

    const project = await delivery.deliveryProjectSave(user, { name: 'Hotel delivery' });
    expect(project.status).toBe(200);
    const deliveryId = (project.body as { project: { id: string } }).project.id;
    expect((await delivery.deliveryProjectLink(user, { id: deliveryId, companyId: company, opportunityId: opportunity })).status).toBe(200);
    expect((await delivery.deliveryProjectLink(user, { id: deliveryId, selectedProposalId: proposalId })).status).toBe(200);
    expect((await delivery.deliveryProjectSave(user, { id: deliveryId, status: 'delivered' })).status).toBe(200);
    expect((await expansions.deliveryExpansionLink(user, { projectId: deliveryId, opportunityId: expansion })).status).toBe(200);

    expect((await research.researchBriefLinks(user, { projectId })).body).toMatchObject({ links: [{ findingId, briefId }] });
    expect((await solution.solutionBriefProvenance(user, { briefId })).body).toMatchObject({ provenance: { producedProposalId: proposalId } });
    expect((await commercial.commercialProposalGet(user, { id: proposalId })).body).toMatchObject({
      proposal: { companyId: company, opportunityId: opportunity, deliveryProjectId: deliveryId, status: 'accepted' },
    });
    expect((await delivery.deliveryProjectGet(user, { id: deliveryId })).body).toMatchObject({
      delivers: { selectedProposalId: proposalId },
    });
    expect(await expansions.deliveryExpansions(workspace, deliveryId)).toMatchObject([{ id: expansion }]);
  }, 30_000);
});
