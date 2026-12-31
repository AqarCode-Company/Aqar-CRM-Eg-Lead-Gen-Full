import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_BUSINESS_PROFILE, EMPTY_HOSPITALITY_DISCOVERY } from '@aqar/contracts/business-profile';

// This journey creates and removes fixtures. Run it only against a disposable test database.
const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('hospitality business journey (PostgreSQL)', () => {
  const workspace = `hospitality-journey-${randomUUID()}`;
  const user = { uid: workspace, email: `${workspace}@example.invalid`, emailVerified: true };
  const company = randomUUID(), sector = randomUUID(), country = randomUUID();
  const opportunity = randomUUID(), expansion = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;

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
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = $1', [workspace]);
    await (await import('./db')).closeDbPool();
  });

  it('carries the hotel discovery and research through a proposal and delivery to expansion', async () => {
    const systems = await import('./marketSystems');
    const discovery = await import('./companyBusinessProfile');
    const researchProjects = await import('./research');
    const research = await import('./researchBriefLinks');
    const solution = await import('./solutionProvenance');
    const blueprints = await import('./solutionBlueprint');
    const commercial = await import('./commercialProposals');
    const delivery = await import('./delivery');
    const expansions = await import('./deliveryExpansion');

    expect((await systems.hospitalitySystemsAdd(user, { market: sector, keys: ['booking'] })).status).toBe(200);
    const systemId = (await pool.query("select id from crm.market_systems where workspace_id=$1 and sector_id=$2 and code='hospitality-booking'", [workspace, sector])).rows[0].id as string;
    const profile = { ...EMPTY_BUSINESS_PROFILE, functionality: ['Direct booking'],
      requirementLinks: [{ requirement: 'Direct booking', systemId }],
      hospitalityDiscovery: { ...EMPTY_HOSPITALITY_DISCOVERY, propertyType: 'independent_hotel' as const, rooms: 42 } };
    expect((await discovery.companyBusinessProfileSave(user, { companyId: company, profile })).status).toBe(200);
    expect((await discovery.companyBusinessCoverage(user, { companyId: company })).body).toMatchObject({
      links: profile.requirementLinks, systems: [{ id: systemId }],
    });
    const study = await researchProjects.researchProjectSave(user, { title: 'Hotel research', scope: 'client', companyId: company, market: sector });
    expect(study.status).toBe(200);
    const projectId = (study.body as { id: string }).id;
    const finding = await researchProjects.researchFindingSave(user, { projectId, body: 'Booking needs' });
    expect(finding.status).toBe(200);
    const findingId = (finding.body as { id: string }).id;
    const created = await research.researchBriefLinks(user, { operation: 'create', findingId, title: 'Hotel booking solution' });
    expect(created.status).toBe(200);
    const { briefId } = created.body as { briefId: string };
    const blueprint = await blueprints.solutionBlueprintSave(user, { briefId, summary: 'Booking delivery' });
    expect(blueprint.status).toBe(200);
    const blueprintId = (blueprint.body as { blueprint: { id: string } }).blueprint.id;
    expect((await blueprints.solutionBlueprintStepSave(user, { blueprintId, name: 'Configure booking' })).status).toBe(200);
    const catalog = await commercial.commercialProposalSave(user, { catalogEntry: {
      kind: 'service', nameAr: 'إعداد الحجز', nameEn: 'Booking setup', priceEgp: 12000, unit: 'per_project',
    } });
    expect(catalog.status).toBe(200);
    const catalogId = (catalog.body as { catalogEntry: { id: string } }).catalogEntry.id;
    const saved = await commercial.commercialProposalSave(user, {
      clientName: 'Test Hotel', language: 'en', companyId: company, tierId: `catalog:${catalogId}`, catalogEntryIds: [catalogId], addonIds: [], extraPages: 0,
      quote: { currency: 'EGP', lines: [{ id: `catalog:${catalogId}`, label: 'Booking setup', amount: 12000, kind: 'tier', unit: 'per_project' }],
        subtotal: 12000, discount: null, total: 12000, monthlyTotal: 0, validityDays: 14, notes: [] },
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    expect((await solution.solutionBriefLinkProposal(user, { briefId, proposalId })).status).toBe(200);
    expect((await commercial.commercialProposalSave(user, { id: proposalId, linkOpportunity: true, opportunityId: opportunity })).status).toBe(200);
    expect((await commercial.commercialProposalSave(user, { id: proposalId, internalApproval: true })).status).toBe(200);
    expect((await commercial.commercialProposalIssue(user, { id: proposalId })).status).toBe(200);
    expect((await commercial.commercialProposalDecide(user, { id: proposalId, decision: 'accepted' })).status).toBe(200);

    const project = await delivery.deliveryProjectSave(user, { name: 'Hotel delivery' });
    expect(project.status).toBe(200);
    const deliveryId = (project.body as { project: { id: string } }).project.id;
    expect((await blueprints.solutionBlueprintSave(user, { id: blueprintId, handoffProjectId: deliveryId, status: 'handed_off' })).status).toBe(200);
    expect((await delivery.deliveryProjectLink(user, { id: deliveryId, companyId: company, opportunityId: opportunity })).status).toBe(200);
    expect((await delivery.deliveryProjectLink(user, { id: deliveryId, selectedProposalId: proposalId })).status).toBe(200);
    expect((await delivery.deliveryProjectSave(user, { id: deliveryId, status: 'delivered' })).status).toBe(200);
    expect((await expansions.deliveryExpansionLink(user, { projectId: deliveryId, opportunityId: expansion })).status).toBe(200);

    expect((await research.researchBriefLinks(user, { projectId })).body).toMatchObject({ links: [{ findingId, briefId }] });
    expect((await researchProjects.researchProjectGet(user, { id: projectId })).body).toMatchObject({
      project: { id: projectId, companyId: company, scope: 'client' },
    });
    expect((await solution.solutionBriefProvenance(user, { briefId })).body).toMatchObject({ provenance: { producedProposalId: proposalId } });
    expect((await commercial.commercialProposalGet(user, { id: proposalId })).body).toMatchObject({
      proposal: { companyId: company, opportunityId: opportunity, deliveryProjectId: deliveryId, status: 'accepted', catalogEntryIds: [catalogId] },
    });
    expect((await delivery.deliveryProjectGet(user, { id: deliveryId })).body).toMatchObject({
      delivers: { selectedProposalId: proposalId }, blueprints: [{ id: blueprintId, briefId, steps: [{ name: 'Configure booking' }] }],
    });
    expect(await expansions.deliveryExpansions(workspace, deliveryId)).toMatchObject([{ id: expansion }]);
  }, 30_000);
});
