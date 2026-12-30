import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;

/** One record chain across the seven-app architecture, using the same handlers as the screens. */
describe.skipIf(!databaseUrl)('idea to delivery journey (PostgreSQL)', () => {
  const ws = `journey-${randomUUID()}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [ws, user.email]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = $1', [ws]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('keeps the same records from the idea through an accepted proposal and delivery', async () => {
    const ideas = await import('./ideas');
    const research = await import('./research');
    const links = await import('./researchBriefLinks');
    const provenance = await import('./solutionProvenance');
    const proposals = await import('./commercialProposals');
    const prospects = await import('./prospects');
    const delivery = await import('./delivery');
    const idOf = (result: { status: number; body: unknown }, key?: string): string => {
      expect(result.status).toBe(200);
      const body = result.body as Record<string, { id: string } | string>;
      return key ? (body[key] as { id: string }).id : body.id as string;
    };

    const ideaId = idOf(await ideas.ideaSave(user, { title: 'Hotel booking', summary: 'Direct bookings' }), 'idea');
    const projectId = idOf(await research.researchProjectSave(user, { title: 'Demand study', ideaId }));
    const findingId = idOf(await research.researchFindingSave(user, { projectId, body: 'Guests need online booking' }));
    const created = await links.researchBriefLinks(user, { operation: 'create', findingId, title: 'Booking solution' });
    expect(created.status).toBe(200);
    const briefId = (created.body as { briefId: string }).briefId;

    const sector = `${ws}-sector`, country = `${ws}-country`, companyId = `${ws}-company`, opportunityId = `${ws}-deal`;
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [sector, ws]);
    await pool.query("insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')", [country, ws]);
    await pool.query("insert into crm.companies (id, workspace_id, name_en, sector_id, country_id, current_stage_code) values ($1, $2, 'Hotel', $3, $4, 'new')", [companyId, ws, sector, country]);
    await pool.query("insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, outcome_type) values ($1, $2, $3, 'won', 'تم الفوز', 'Won', 'won')", [`${ws}-won`, ws, sector]);
    await pool.query("insert into crm.opportunities (id, workspace_id, company_id, sector_id, title, stage_code) values ($1, $2, $3, $4, 'Booking deal', 'new')", [opportunityId, ws, companyId, sector]);

    const price = Number((await pool.query("select price_egp from crm.website_pricing_plans where id = 'start'")).rows[0].price_egp);
    const proposalId = idOf(await proposals.commercialProposalSave(user, {
      clientName: 'Hotel', companyId, tierId: 'start', addonIds: [], extraPages: 0,
      quote: { currency: 'EGP', lines: [{ id: 'tier:start', label: 'Start', amount: price, kind: 'tier' }],
        subtotal: price, discount: null, total: price, monthlyTotal: 0, validityDays: 14, notes: [] },
    }), 'proposal');
    expect((await provenance.solutionBriefLinkProposal(user, { briefId, proposalId })).status).toBe(200);
    expect((await proposals.commercialProposalSave(user, { id: proposalId, linkOpportunity: true, opportunityId })).status).toBe(200);
    expect((await proposals.commercialProposalSave(user, { id: proposalId, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalIssue(user, { id: proposalId })).status).toBe(200);
    expect((await proposals.commercialProposalDecide(user, { id: proposalId, decision: 'accepted' })).status).toBe(200);
    expect((await prospects.prospectSetStage(user, { companyId, stageCode: 'won' })).status).toBe(200);
    const deliveryId = idOf(await delivery.deliveryProjectSave(user, { opportunityId }), 'project');

    expect((await research.researchProjectGet(user, { id: projectId })).body).toMatchObject({ project: { ideaId } });
    expect((await links.researchBriefLinks(user, { briefId })).body).toMatchObject({ links: [{ findingId, projectId, briefId }] });
    expect((await provenance.solutionBriefProvenance(user, { briefId })).body).toMatchObject({ provenance: { producedProposalId: proposalId } });
    expect((await proposals.commercialProposalGet(user, { id: proposalId })).body).toMatchObject({ proposal: { opportunityId, status: 'accepted' } });
    expect((await delivery.deliveryProjectGet(user, { id: deliveryId })).body).toMatchObject({ project: { companyId, opportunityId } });
  }, 30000);
});
