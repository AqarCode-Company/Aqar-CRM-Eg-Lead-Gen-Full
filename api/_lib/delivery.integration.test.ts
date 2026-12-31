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

  it('lists only the projects of clients in the market chosen in the header', async () => {
    const { id, companyId } = await linkedProject();
    const sector = `${wsA}-hotels`;
    await pool.query(
      "insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels-scope', 'فنادق', 'Hotels')",
      [sector, wsA],
    );
    await pool.query('update crm.companies set sector_id = $1 where id = $2', [sector, companyId]);
    const loose = (await delivery.deliveryProjectSave(userA, { name: 'No client', clientName: 'Walk-in' })).body as {
      project: { id: string };
    };
    const ids = async (scope: Record<string, string>) =>
      ((await delivery.deliveryProjectsPage(userA, { limit: 100, ...scope })).body as { projects: { id: string }[] }).projects.map(
        (project) => project.id,
      );
    expect(await ids({})).toEqual(expect.arrayContaining([id, loose.project.id]));
    // Under the market, the project of the client in it; one with no client has no market.
    expect(await ids({ market: sector })).toEqual([id]);
    expect(await ids({ market: `${wsB}-other` })).toEqual([]);
  });

  it('searches linked company names and pages projects without crossing workspaces', async () => {
    const ids: string[] = [];
    for (const suffix of ['Alpha', 'Beta', 'Gamma']) {
      const created = await delivery.deliveryProjectSave(userA, { name: `Handoff cursor ${suffix}` });
      ids.push((created.body as { project: { id: string } }).project.id);
    }
    const foreign = await delivery.deliveryProjectSave(userB, { name: 'Handoff cursor foreign-only marker' });
    const foreignId = (foreign.body as { project: { id: string } }).project.id;
    const sameTimestamp = new Date('2026-12-31T12:00:00.000Z');
    await pool.query(
      'update crm.delivery_projects set updated_at = $1 where workspace_id = $2 and id = any($3::text[])',
      [sameTimestamp, wsA, ids],
    );

    const first = JSON.parse(JSON.stringify(await delivery.deliveryProjectsPage(userA, { search: 'Handoff cursor', limit: 2 }))).body as {
      projects: Array<{ id: string }>;
      hasMore: boolean;
      nextCursor: { updatedAt: string; id: string } | null;
    };
    expect(first.projects).toHaveLength(2);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).not.toBeNull();
    expect(first.projects.some((project) => project.id === foreignId)).toBe(false);

    const later = JSON.parse(JSON.stringify(await delivery.deliveryProjectsPage(userA, {
      search: 'Handoff cursor', limit: 2, cursor: first.nextCursor,
    }))).body as { projects: Array<{ id: string }>; hasMore: boolean; nextCursor: unknown };
    expect(later.projects).toHaveLength(1);
    expect(new Set([...first.projects, ...later.projects].map((project) => project.id)).size).toBe(3);
    expect(later.hasMore).toBe(false);
    expect(later.nextCursor).toBeNull();

    const noMatches = await delivery.deliveryProjectsPage(userA, { search: 'Handoff cursor foreign-only marker', limit: 20 });
    expect((noMatches.body as { projects: unknown[] }).projects).toEqual([]);

    const linked = await linkedProject();
    await pool.query('update crm.companies set name_en = $1 where workspace_id = $2 and id = $3',
      ['Linked Company Search Marker', wsA, linked.companyId]);
    const companyMatches = await delivery.deliveryProjectsPage(userA, { search: 'Linked Company Search Marker', limit: 20 });
    expect((companyMatches.body as { projects: Array<{ id: string }> }).projects.map((project) => project.id)).toContain(linked.id);
  });

  it('inherits the systems of the proposal the client accepted, in the client market', async () => {
    const { id, companyId, opportunityId } = await linkedProject();
    const proposals = await import('./commercialProposals');
    const read = async () =>
      ((await delivery.deliveryProjectGet(userA, { id })).body as {
        delivers: { proposal: { id: string; status: string } | null; systems: { nameEn: string }[] };
      }).delivers;
    expect(await read()).toMatchObject({ proposal: null, systems: [], selectedProposalId: null, proposalOptions: [] });

    const hotels = `${wsA}-hotels-d`;
    const clinics = `${wsA}-clinics-d`;
    await pool.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level) values
         ($1, $3, 'hotels-d', 'فنادق', 'Hotels', 'type'), ($2, $3, 'clinics-d', 'عيادات', 'Clinics', 'type')`,
      [hotels, clinics, wsA],
    );
    await pool.query('update crm.companies set sector_id = $1 where id = $2', [hotels, companyId]);
    await pool.query(
      `insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, plan_id, addon_id, position) values
         ($1, $5, $6, 'site', 'موقع', 'Hotel website', 'direct_sales', 'start', null, 1),
         ($2, $5, $6, 'geo', 'خرائط', 'Maps listing', 'visibility', null, 'addon:geo', 2),
         ($3, $5, $6, 'shop', 'متجر', 'Gift shop', 'direct_sales', 'store', null, 3),
         ($4, $5, $7, 'clinic-site', 'موقع عيادة', 'Clinic website', 'direct_sales', 'start', null, 1)`,
      [`${wsA}-s1`, `${wsA}-s2`, `${wsA}-s3`, `${wsA}-s4`, wsA, hotels, clinics],
    );
    const proposal = (key: string, status: string, tier: string, addons: string[], decided: string | null) =>
      pool.query(
        `insert into crm.commercial_proposals (id, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
           discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at, decided_at)
         values ($1, $2, 'Client', $3, $4, $5, 0, 'EGP', 'ar', 'none', 1, 0, 1, 14, '{}'::jsonb, $2, $6, $1, '2027-01-01T10:00:00Z', $7)`,
        [`${wsA}-${key}`, wsA, companyId, tier, addons, status, decided],
      );
    await proposal('issued', 'issued', 'store', [], null);
    // A proposal for the same company is not necessarily for this opportunity.
    expect(await read()).toMatchObject({ proposal: null, systems: [], selectedProposalId: null, proposalOptions: [] });
    const link = (key: string, deal: string | null) => proposals.commercialProposalSave(userA, {
      id: `${wsA}-${key}`, linkOpportunity: true, opportunityId: deal,
    });
    expect(await link('issued', 'missing-opportunity')).toMatchObject({ status: 400 });
    expect((await link('issued', opportunityId)).status).toBe(200);
    expect(await read()).toMatchObject({
      proposal: { id: `${wsA}-issued`, reference: `${wsA}-issued`, status: 'issued' },
      systems: [expect.objectContaining({ nameEn: 'Gift shop' })],
    });
    // An accepted proposal wins over a newer issued one; the clinic system of the same plan stays out.
    await proposal('accepted', 'accepted', 'start', ['addon:geo'], '2027-01-02T10:00:00Z');
    expect((await link('accepted', opportunityId)).status).toBe(200);
    const after = await read();
    expect(after.proposal).toMatchObject({ id: `${wsA}-accepted`, status: 'accepted' });
    expect(after.systems.map((system) => system.nameEn)).toEqual(['Hotel website', 'Maps listing']);
    await proposal('other-accepted', 'accepted', 'store', [], '2027-01-03T10:00:00Z');
    expect((await link('other-accepted', opportunityId)).status).toBe(200);
    expect(await read()).toMatchObject({ proposal: null, systems: [], ambiguous: true });
    expect((await link('other-accepted', null)).status).toBe(200);
    expect((await read()).proposal?.id).toBe(`${wsA}-accepted`);
    const revision = await proposals.commercialProposalRevise(userA, { id: `${wsA}-accepted` });
    expect(revision.body).toMatchObject({ proposal: { opportunityId, status: 'draft' } });
    expect((await delivery.deliveryProjectGet(userB, { id })).status).toBe(404);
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

  it('refuses a second project on one won opportunity, and records the handover', async () => {
    const companyId = `company-${randomUUID()}`;
    const opportunityId = `opportunity-${randomUUID()}`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_en, sector_id, country_id) values ($1, $2, 'Client', 'sector', 'eg')`,
      [companyId, wsA],
    );
    await pool.query(
      `insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id, status)
       values ($1, $2, $3, 'Won deal', 'stage', 'sector', 'won')`,
      [opportunityId, wsA, companyId],
    );

    const first = await delivery.deliveryProjectSave(userA, { opportunityId });
    expect(first.status).toBe(200);
    const projectId = (first.body as { project: { id: string } }).project.id;

    // The handover path locks the deal and refuses the second one...
    expect(await delivery.deliveryProjectSave(userA, { opportunityId })).toMatchObject({
      status: 409, body: { code: 'project_exists' },
    });
    // ...and the manual link, which takes no lock, is refused by 0054's unique index rather than
    // leaving two projects on the deal.
    const manual = await delivery.deliveryProjectSave(userA, { name: 'Manual project' });
    const manualId = (manual.body as { project: { id: string } }).project.id;
    expect(await delivery.deliveryProjectLink(userA, { id: manualId, opportunityId })).toMatchObject({
      status: 409, body: { code: 'project_exists' },
    });

    const audited = await pool.query<{ action: string; actor_label: string; new_values: { opportunity_id: string } }>(
      "select action, actor_label, new_values from crm.audit_logs where workspace_id = $1 and entity = 'delivery_projects' and entity_id = $2",
      [wsA, projectId],
    );
    expect(audited.rows[0]).toMatchObject({ action: 'delivery_project_created', actor_label: userA.email });
    expect(audited.rows[0].new_values.opportunity_id).toBe(opportunityId);
  });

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

  it('starts one project from a won opportunity, with its name, client and links', async () => {
    const { companyId, opportunityId: linked } = await linkedProject();
    // Already linked to a project by hand, so the hand-over is refused once it is won.
    await pool.query("update crm.opportunities set status = 'won' where id = $1", [linked]);
    expect((await delivery.deliveryProjectSave(userA, { opportunityId: linked })).body).toMatchObject({ code: 'project_exists' });

    const opportunityId = `opportunity-${randomUUID()}`;
    await pool.query(
      `insert into crm.opportunities (id, workspace_id, company_id, title, stage_code, sector_id)
       values ($1, $2, $3, 'Hotel site', 'won', 'sector')`,
      [opportunityId, wsA, companyId],
    );
    expect((await delivery.deliveryProjectSave(userA, { opportunityId })).body).toMatchObject({ code: 'opportunity_not_won' });
    await pool.query("update crm.opportunities set status = 'won' where id = $1", [opportunityId]);
    expect((await delivery.deliveryProjectSave(userB, { opportunityId })).body).toMatchObject({ code: 'bad_opportunity' });

    const results = await Promise.all([
      delivery.deliveryProjectSave(userA, { opportunityId }),
      delivery.deliveryProjectSave(userA, { opportunityId }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const created = results.find((result) => result.status === 200)?.body as { project: { id: string } };
    const read = await delivery.deliveryProjectGet(userA, { id: created.project.id });
    expect((read.body as { project: unknown }).project).toMatchObject({
      name: 'Hotel site',
      clientName: 'Client',
      status: 'planned',
      companyId,
      opportunityId,
    });
  });

  it('moves a milestone and a deliverable, keeps what was not named, and refuses another workspace', async () => {
    const created = await delivery.deliveryProjectSave(userA, { name: 'Moves' });
    const projectId = (created.body as { project: { id: string } }).project.id;
    const milestone = await delivery.deliveryMilestoneSave(userA, { projectId, name: 'Kickoff', dueAt: '2027-01-10' });
    const milestoneId = (milestone.body as { milestone: { id: string } }).milestone.id;
    const moveMilestone = async (status: string) =>
      (await delivery.deliveryMilestoneSave(userA, { projectId, id: milestoneId, status })).body as {
        milestone: { name: string; status: string; dueAt: Date; reachedAt: Date | null };
      };
    const reached = await moveMilestone('reached');
    expect(reached.milestone).toMatchObject({ name: 'Kickoff', status: 'reached', dueAt: new Date('2027-01-10') });
    expect(reached.milestone.reachedAt).toBeInstanceOf(Date);
    expect((await moveMilestone('reached')).milestone.reachedAt).toEqual(reached.milestone.reachedAt);
    expect((await moveMilestone('missed')).milestone.reachedAt).toBeNull();

    const deliverable = await delivery.deliveryDeliverableSave(userA, { projectId, milestoneId, name: 'Pack', kind: 'access' });
    const id = (deliverable.body as { deliverable: { id: string } }).deliverable.id;
    expect((await delivery.deliveryDeliverableSave(userA, { projectId, id, status: 'accepted' })).body).toMatchObject({
      deliverable: { name: 'Pack', kind: 'access', status: 'accepted', milestoneId },
    });
    const shared = async () =>
      (await pool.query('select shared_at from crm.delivery_deliverables where id = $1', [id])).rows[0].shared_at;
    expect(await shared()).toBeInstanceOf(Date);
    await delivery.deliveryDeliverableSave(userA, { projectId, id, status: 'pending' });
    expect(await shared()).toBeNull();

    expect((await delivery.deliveryMilestoneSave(userB, { projectId, id: milestoneId, status: 'reached' })).status).toBe(404);
    expect((await delivery.deliveryDeliverableSave(userB, { projectId, id, status: 'accepted' })).status).toBe(404);
    expect((await delivery.deliveryMilestoneSave(userA, { projectId, id: milestoneId, status: 'done' })).status).toBe(400);
  });

  it('keeps the note of a criterion when only its state moves', async () => {
    const created = await delivery.deliveryProjectSave(userA, { name: 'Checklist' });
    const projectId = (created.body as { project: { id: string } }).project.id;
    const added = await delivery.deliveryChecklistSave(userA, { projectId, label: 'Contract', note: 'signed copy' });
    const id = (added.body as { item: { id: string } }).item.id;
    const save = (body: Record<string, unknown>) => delivery.deliveryChecklistSave(userA, { projectId, id, ...body });
    expect((await save({ state: 'met' })).body).toMatchObject({ item: { state: 'met', note: 'signed copy' } });
    expect((await save({ note: 'archived' })).body).toMatchObject({ item: { state: 'met', note: 'archived' } });
    expect((await save({ state: 'finished' })).status).toBe(400);
  });

  it('starts onboarding once, apart from the qualification criteria', async () => {
    const created = await delivery.deliveryProjectSave(userA, { name: 'Onboarding' });
    const projectId = (created.body as { project: { id: string } }).project.id;
    const list = async (kind?: string) => {
      const page = await delivery.deliveryChecklistPage(userA, { projectId, ...(kind ? { kind } : {}) });
      return (page.body as { items: Array<{ label: string; state: string; position: number }> }).items;
    };
    await delivery.deliveryChecklistSave(userA, { projectId, label: 'Contract' });
    expect((await delivery.deliveryOnboardingStart(userB, { projectId, steps: ['Theirs'] })).status).toBe(404);

    // Two people press it at once: one list, not two.
    const starts = await Promise.all(
      [1, 2].map(() => delivery.deliveryOnboardingStart(userA, { projectId, steps: ['Kickoff', 'Access'] })),
    );
    expect(starts.map((start) => start.status).sort((a, b) => a - b)).toEqual([200, 409]);
    await delivery.deliveryChecklistSave(userA, { projectId, kind: 'onboarding', label: 'Training' });

    expect((await list('onboarding')).map((item) => [item.position, item.label])).toEqual([
      [0, 'Kickoff'],
      [1, 'Access'],
      [2, 'Training'],
    ]);
    expect((await list()).map((item) => item.label)).toEqual(['Contract']);
    const audited = await pool.query(
      `select count(*)::int as count from crm.audit_logs a
         join crm.delivery_checklist_items i on i.workspace_id = a.workspace_id and i.id = a.entity_id
        where i.workspace_id = $1 and i.project_id = $2 and i.kind = 'onboarding'`,
      [wsA, projectId],
    );
    expect(audited.rows[0].count).toBe(3);
  });
});
