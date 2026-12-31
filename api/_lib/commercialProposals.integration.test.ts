import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The proposal the browser saves is the proposal Postgres holds.
 *
 * The screen proves the optimistic update; this proves the row: save, read back, issue, decide and
 * revise against the real schema, with the published price list the migrations seed.
 */
integration('commercial proposals persist, issue and revise (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `proposal-ws-a-${run}`;
  const wsB = `proposal-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let proposals: typeof import('./commercialProposals');
  let tierPrice = 0;
  let addonPrice = 0;
  let id = '';

  const quote = () => ({
    currency: 'EGP',
    lines: [
      { id: 'tier:start', label: 'موقع بداية', amount: tierPrice, kind: 'tier' },
      { id: 'addon:maintenance', label: 'صيانة ودعم شهري', amount: addonPrice, kind: 'addon', unit: 'per_month' },
    ],
    // The one-time subtotal: the per_month add-on is not part of what the client pays once, which is
    // the definition the screen builds and the printable document prints.
    subtotal: tierPrice,
    discount: null,
    total: tierPrice,
    monthlyTotal: addonPrice,
    validityDays: 14,
    notes: [],
  });
  const tierOnlyQuote = () => ({
    ...quote(), lines: quote().lines.filter(line => line.kind === 'tier'), monthlyTotal: 0,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    proposals = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, `${wsA}@example.invalid`, wsB, `${wsB}@example.invalid`]);
    const plan = await pool.query<{ price_egp: number }>("select price_egp from crm.website_pricing_plans where id = 'start'");
    const addon = await pool.query<{ price_egp: number }>("select price_egp from crm.website_pricing_addons where id = 'addon:maintenance'");
    tierPrice = Number(plan.rows[0].price_egp);
    addonPrice = Number(addon.rows[0].price_egp);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('saves a draft, reads it back with the same figures and issues it with a reference', async () => {
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'شركة النور', tierId: 'start', addonIds: ['addon:maintenance'], extraPages: 0, quote: quote(),
    });
    expect(saved.status).toBe(200);
    const draft = (saved.body as { proposal: { id: string; status: string; total: number; reference: string | null } }).proposal;
    expect(draft).toMatchObject({ status: 'draft', reference: null, total: tierPrice });
    id = draft.id;

    const read = await proposals.commercialProposalGet(userA, { id });
    expect((read.body as { proposal: { total: number; quote: { lines: unknown[] } } }).proposal).toMatchObject({
      total: tierPrice,
    });
    expect((read.body as { proposal: { quote: { lines: unknown[] } } }).proposal.quote.lines).toHaveLength(2);

    expect(await proposals.commercialProposalIssue(userA, { id })).toMatchObject({ status: 409, body: { code: 'approval_required' } });
    expect((await proposals.commercialProposalSave(userA, { id, internalApproval: true })).status).toBe(200);
    const issued = await proposals.commercialProposalIssue(userA, { id });
    const reference = (issued.body as { proposal: { reference: string } }).proposal.reference;
    expect(reference).toMatch(/^CP-\d{8}-[0-9A-F]{6}$/);
    const row = await pool.query<{ status: string; reference: string; issued_at: Date }>(
      'select status, reference, issued_at from crm.commercial_proposals where id = $1', [id]);
    expect(row.rows[0]).toMatchObject({ status: 'issued', reference });

    expect(await proposals.commercialProposalDecide(userA, { id, decision: 'accepted' })).toMatchObject({ status: 200 });
    const decided = await pool.query<{ status: string; decided_at: Date }>(
      'select status, decided_at from crm.commercial_proposals where id = $1', [id]);
    expect(decided.rows[0].status).toBe('accepted');
    expect(decided.rows[0].decided_at).toBeInstanceOf(Date);
  });

  it('rejects a quote that omits a selected add-on or changes its billing unit', async () => {
    const base = { clientName: 'عميل التحقق', tierId: 'start', addonIds: ['addon:maintenance'] };
    const missing = await proposals.commercialProposalSave(userA, { ...base, quote: tierOnlyQuote() });
    expect(missing).toMatchObject({ status: 400, body: { code: 'bad_quote_selection' } });
    const changed = quote();
    changed.lines[1] = { ...changed.lines[1], unit: 'per_project' };
    changed.subtotal = tierPrice + addonPrice;
    changed.total = tierPrice + addonPrice;
    changed.monthlyTotal = 0;
    const refused = await proposals.commercialProposalSave(userA, { ...base, quote: changed });
    expect(refused).toMatchObject({ status: 400, body: { code: 'bad_quote_selection' } });
  });

  it('enforces published add-on requirements and exclusions on the server', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map(key => `addon:rule-test-${run}-${key}`);
    try {
      await pool.query(`insert into crm.website_pricing_addons
        (id,name_en,name_ar,unit,price_egp,includes_en,includes_ar)
        select id,id,id,'per_project',10,'{}'::text[],'{}'::text[] from unnest($1::text[]) as id`, [[a, b, c]]);
      await pool.query(`insert into crm.website_addon_selection_rules (addon_id,related_addon_id,rule_kind)
        values ($1,$2,'requires'),($1,$3,'excludes')`, [a, b, c]);
      const save = (ids: string[]) => {
        const base = tierOnlyQuote();
        return proposals.commercialProposalSave(userA, {
          clientName: 'عميل قواعد الكتالوج', tierId: 'start', addonIds: ids,
          quote: { ...base, lines: [...base.lines, ...ids.map(id => ({
            id, label: id, amount: 10, kind: 'addon', unit: 'per_project',
          }))], subtotal: tierPrice + ids.length * 10, total: tierPrice + ids.length * 10 },
        });
      };
      expect(await save([a])).toMatchObject({ status: 400, body: { code: 'addon_rule' } });
      expect(await save([a, b, c])).toMatchObject({ status: 400, body: { code: 'addon_rule' } });
      expect((await save([a, b])).status).toBe(200);
    } finally {
      await pool.query('delete from crm.website_addon_selection_rules where addon_id = any($1::text[])', [[a, b, c]]);
      await pool.query('delete from crm.website_pricing_addons where id = any($1::text[])', [[a, b, c]]);
    }
  });

  it('refuses a quote priced from a list that is no longer published', async () => {
    const stale = quote();
    stale.lines[0].amount = tierPrice - 1000;
    stale.subtotal = tierPrice - 1000;
    stale.total = tierPrice - 1000;
    const refused = await proposals.commercialProposalSave(userA, {
      clientName: 'شركة قديمة', tierId: 'start', addonIds: ['addon:maintenance'], quote: stale,
    });
    expect(refused).toMatchObject({ status: 409, body: { code: 'price_changed' } });
  });

  it('records promotion usage once, serializes the last use and carries a revision forward', async () => {
    const promotionId = randomUUID();
    await pool.query(
      `insert into crm.price_promotions
        (id, workspace_id, code, name_ar, kind, value, starts_on, ends_on, max_uses)
       values ($1,$2,$3,'عرض تجريبي','amount',1,current_date,current_date + 30,1)`,
      [promotionId, userA.uid, `test-${run}`],
    );
    const discounted = () => ({
      ...quote(),
      discount: { kind: 'amount', value: 1, amount: 1, reason: 'عرض تجريبي', actor: 'Sales' },
      total: tierPrice - 1,
    });
    const drafts: string[] = [];
    for (const clientName of ['العميل الأول', 'العميل الثاني']) {
      const saved = await proposals.commercialProposalSave(userA, {
        clientName, tierId: 'start', addonIds: ['addon:maintenance'], promotionId, quote: discounted(),
      });
      expect(saved.status).toBe(200);
      const draftId = (saved.body as { proposal: { id: string } }).proposal.id;
      drafts.push(draftId);
      expect((await proposals.commercialProposalSave(userA, { id: draftId, internalApproval: true })).status).toBe(200);
    }
    const issues = await Promise.all(drafts.map((draftId) => proposals.commercialProposalIssue(userA, { id: draftId })));
    expect(issues.map((result) => result.status).sort()).toEqual([200, 409]);
    const winner = drafts[issues.findIndex((result) => result.status === 200)];
    const revised = await proposals.commercialProposalRevise(userA, { id: winner });
    const revision = (revised.body as { proposal: { id: string } }).proposal.id;
    expect((await proposals.commercialProposalSave(userA, { id: revision, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalIssue(userA, { id: revision })).status).toBe(200);
    const ledger = await pool.query<{ proposal_id: string; status: string; proposal_discount_egp: string }>(
      `select r.proposal_id, p.status, r.proposal_discount_egp from crm.promotion_redemptions r
        join crm.commercial_proposals p on p.workspace_id = r.workspace_id and p.id = r.proposal_id
       where r.workspace_id = $1 and r.promotion_id = $2`, [userA.uid, promotionId],
    );
    expect(ledger.rows).toHaveLength(2);
    expect(ledger.rows.find((row) => row.proposal_id === winner)?.status).toBe('superseded');
    expect(ledger.rows.find((row) => row.proposal_id === revision)).toMatchObject({ status: 'issued', proposal_discount_egp: '1.00' });
  });

  it('snapshots partner agreements on issue and keeps earlier versions unchanged', async () => {
    const savedPartner = await proposals.commercialProposalSave(userA, {
      partnerEntry: { name: 'شريك الإحالة', commissionBps: 750 },
    });
    const partner = (savedPartner.body as { partner: { id: string } }).partner;
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'عميل الشريك', tierId: 'start', addonIds: ['addon:maintenance'], partnerId: partner.id, quote: quote(),
    });
    expect(saved.status).toBe(200);
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: proposalId, internalApproval: true });
    const issued = await proposals.commercialProposalIssue(userA, { id: proposalId });
    expect(issued).toMatchObject({ status: 200, body: { proposal: {
      partnerAttribution: { partnerId: partner.id, name: 'شريك الإحالة', commissionBps: 750 },
    } } });
    await proposals.commercialProposalSave(userA, {
      partnerEntry: { id: partner.id, name: 'الشريك المحدث', commissionBps: 900 },
    });
    const original = await proposals.commercialProposalGet(userA, { id: proposalId });
    expect(original).toMatchObject({ body: { proposal: { partnerAttribution: { name: 'شريك الإحالة', commissionBps: 750 } } } });
    const revised = await proposals.commercialProposalRevise(userA, { id: proposalId });
    const revision = (revised.body as { proposal: { id: string; partnerId: string } }).proposal;
    expect(revision.partnerId).toBe(partner.id);
    await proposals.commercialProposalSave(userA, { id: revision.id, internalApproval: true });
    const next = await proposals.commercialProposalIssue(userA, { id: revision.id });
    expect(next).toMatchObject({ status: 200, body: { proposal: {
      partnerAttribution: { partnerId: partner.id, name: 'الشريك المحدث', commissionBps: 900 },
    } } });
    expect((await proposals.commercialProposalGet(userA, { id: proposalId }))).toMatchObject({
      body: { proposal: { partnerAttribution: { commissionBps: 750 } } },
    });
  });

  it('calculates commission from net confirmed collections and reverses it on refunds', async () => {
    const partnerResult = await proposals.commercialProposalSave(userA, {
      partnerEntry: { name: 'شريك التحصيل', commissionBps: 750 },
    });
    const partnerId = (partnerResult.body as { partner: { id: string } }).partner.id;
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'عميل التحصيل', tierId: 'start', addonIds: ['addon:maintenance'], partnerId, quote: quote(),
    });
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: proposalId, internalApproval: true });
    await proposals.commercialProposalIssue(userA, { id: proposalId });
    const entry = (kind: 'collection' | 'refund', amount: string, reference: string) =>
      proposals.commercialProposalSave(userA, { collectionEntry: { proposalId, kind, amount, reference } });
    expect((await entry('collection', '100.10', 'receipt-' + run)).status).toBe(409);
    await proposals.commercialProposalDecide(userA, { id: proposalId, decision: 'accepted' });
    expect(await entry('collection', '100.10', 'receipt-' + run)).toMatchObject({
      status: 200, body: { collection: { netPiasters: 10010, commissionPiasters: 751 } },
    });
    expect(await entry('collection', '100.10', 'receipt-' + run)).toMatchObject({
      status: 200, body: { collection: { netPiasters: 10010 } },
    });
    expect((await entry('collection', '101.00', 'receipt-' + run)).status).toBe(409);
    expect(await entry('refund', '20.10', 'refund-' + run)).toMatchObject({
      status: 200, body: { collection: { netPiasters: 8000, refundedPiasters: 2010, commissionPiasters: 600 } },
    });
    expect((await entry('refund', '80.01', 'excess-' + run)).status).toBe(409);
    const revised = await proposals.commercialProposalRevise(userA, { id: proposalId });
    const revisionId = (revised.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: revisionId, internalApproval: true });
    expect(await proposals.commercialProposalIssue(userA, { id: revisionId })).toMatchObject({
      status: 409, body: { code: 'collected_revision' },
    });
    const read = await proposals.commercialProposalGet(userA, { id: proposalId });
    expect((read.body as { proposal: { collectionEntries: unknown[] } }).proposal.collectionEntries).toHaveLength(2);
  });

  it('issues immutable internal invoices and receipts from accepted proposals and recorded entries', async () => {
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'عميل المستندات', tierId: 'start', addonIds: ['addon:maintenance'], quote: quote(),
    });
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    const issue = (collectionEntryId?: string) => proposals.commercialProposalSave(userA, {
      documentEntry: { proposalId, ...(collectionEntryId ? { collectionEntryId } : {}) },
    });
    expect((await issue()).status).toBe(409);
    await proposals.commercialProposalSave(userA, { id: proposalId, internalApproval: true });
    await proposals.commercialProposalIssue(userA, { id: proposalId });
    await proposals.commercialProposalDecide(userA, { id: proposalId, decision: 'accepted' });
    const invoice = (await issue()).body as { document: { id: string; kind: string; snapshot: { amountPiasters: number } } };
    expect(invoice.document).toMatchObject({ kind: 'invoice', snapshot: { amountPiasters: tierPrice * 100 } });
    expect((await issue()).body).toMatchObject({ document: { id: invoice.document.id } });
    expect((await issue('missing')).status).toBe(404);
    await proposals.commercialProposalSave(userA, {
      collectionEntry: { proposalId, kind: 'collection', amount: '100.00', reference: 'doc-payment-' + run },
    });
    await proposals.commercialProposalSave(userA, {
      collectionEntry: { proposalId, kind: 'refund', amount: '10.00', reference: 'doc-refund-' + run },
    });
    const read = await proposals.commercialProposalGet(userA, { id: proposalId });
    const entries = (read.body as { proposal: { collectionEntries: Array<{ id: string; kind: string }> } }).proposal.collectionEntries;
    const receipt = await issue(entries.find((entry) => entry.kind === 'collection')!.id);
    const refund = await issue(entries.find((entry) => entry.kind === 'refund')!.id);
    expect(receipt).toMatchObject({ status: 200, body: { document: { kind: 'receipt', invoiceId: invoice.document.id,
      snapshot: { amountPiasters: 10000 } } } });
    expect(refund).toMatchObject({ status: 200, body: { document: { kind: 'refund_receipt', invoiceId: invoice.document.id,
      snapshot: { amountPiasters: 1000 } } } });
    const retrieved = await proposals.commercialProposalGet(userA, { id: proposalId, documentId: invoice.document.id });
    expect(retrieved).toMatchObject({ status: 200, body: { document: { id: invoice.document.id, kind: 'invoice' } } });
    const revised = await proposals.commercialProposalRevise(userA, { id: proposalId });
    const revisionId = (revised.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: revisionId, internalApproval: true });
    expect(await proposals.commercialProposalIssue(userA, { id: revisionId })).toMatchObject({
      status: 409, body: { code: 'collected_revision' },
    });
  });

  it('versions agreed contracts only after internal and recorded client approval', async () => {
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'عميل العقد', tierId: 'start', addonIds: ['addon:maintenance'], quote: quote(),
    });
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    const contract = (command: Record<string, unknown>) => proposals.commercialProposalSave(userA, {
      contractEntry: { proposalId, ...command },
    });
    const baseline = { operation: 'create', scope: 'الموقع', terms: 'التسليم خلال شهر', reference: 'signed-1' };
    expect((await contract(baseline)).status).toBe(409);
    await proposals.commercialProposalSave(userA, { id: proposalId, internalApproval: true });
    await proposals.commercialProposalIssue(userA, { id: proposalId });
    await proposals.commercialProposalDecide(userA, { id: proposalId, decision: 'accepted' });
    const created = await contract(baseline);
    expect(created).toMatchObject({ status: 200, body: { contract: { currentVersion: 1,
      versions: [{ version: 1, scope: 'الموقع', amountPiasters: tierPrice * 100 }] } } });
    const change = { operation: 'request', scope: 'الموقع والحجز', terms: 'التسليم خلال شهرين',
      amount: '12345.67', reason: 'إضافة الحجز' };
    await contract(change);
    const requested = await contract(change);
    const changes = (requested.body as { contract: { changes: Array<{ id: string }> } }).contract.changes;
    const [first, second] = changes.map((entry) => entry.id);
    expect((await contract({ operation: 'approve', changeId: first, reference: 'client-1' })).status).toBe(409);
    await contract({ operation: 'internal_approve', changeId: first });
    await contract({ operation: 'internal_approve', changeId: second });
    const approved = await contract({ operation: 'approve', changeId: first, reference: 'client-1' });
    expect(approved).toMatchObject({ status: 200, body: { contract: { currentVersion: 2,
      versions: [{ version: 1, scope: 'الموقع' }, { version: 2, scope: 'الموقع والحجز', amountPiasters: 1234567 }] } } });
    expect((await contract({ operation: 'approve', changeId: second, reference: 'client-2' })).status).toBe(409);
    expect((await contract({ operation: 'reject', changeId: second, reference: 'rejected-2' })).status).toBe(200);
    const revised = await proposals.commercialProposalRevise(userA, { id: proposalId });
    const revisionId = (revised.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: revisionId, internalApproval: true });
    expect((await proposals.commercialProposalIssue(userA, { id: revisionId })).status).toBe(409);
  });

  it('bills approved scope increases separately and allocates collections to the correct invoice', async () => {
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'عميل تغيير النطاق', tierId: 'start', addonIds: ['addon:maintenance'], quote: quote(),
    });
    const proposalId = (saved.body as { proposal: { id: string } }).proposal.id;
    await proposals.commercialProposalSave(userA, { id: proposalId, internalApproval: true });
    await proposals.commercialProposalIssue(userA, { id: proposalId });
    await proposals.commercialProposalDecide(userA, { id: proposalId, decision: 'accepted' });
    const contract = (input: Record<string, unknown>) => proposals.commercialProposalSave(userA, { contractEntry: { proposalId, ...input } });
    await contract({ operation: 'create', scope: 'موقع', terms: 'شروط', reference: 'signed' });
    const request = await contract({ operation: 'request', scope: 'موقع وحجز', terms: 'شروط', reason: 'حجز',
      amount: (tierPrice + 1000).toFixed(2) });
    const changeId = (request.body as { contract: { changes: Array<{ id: string }> } }).contract.changes[0].id;
    const bill = () => proposals.commercialProposalSave(userA, { documentEntry: { proposalId, changeRequestId: changeId } });
    expect((await bill()).status).toBe(409);
    await contract({ operation: 'internal_approve', changeId });
    await contract({ operation: 'approve', changeId, reference: 'signed-change' });
    expect((await bill()).status).toBe(409);
    const original = await proposals.commercialProposalSave(userA, { documentEntry: { proposalId } });
    expect(original).toMatchObject({ status: 200, body: { document: { snapshot: { amountPiasters: tierPrice * 100 } } } });
    const issued = await bill();
    expect(issued).toMatchObject({ status: 200, body: { document: { changeRequestId: changeId, snapshot: { amountPiasters: 100000 } } } });
    const invoiceId = (issued.body as { document: { id: string } }).document.id;
    expect((await bill()).body).toMatchObject({ document: { id: invoiceId } });
    const collect = (amount: string, reference: string, kind = 'collection') => proposals.commercialProposalSave(userA, {
      collectionEntry: { proposalId, invoiceId, amount, reference, kind },
    });
    expect((await collect('1000.01', 'change-too-much-' + run)).status).toBe(409);
    expect((await collect('1000.00', 'change-paid-' + run)).status).toBe(200);
    const read = await proposals.commercialProposalGet(userA, { id: proposalId });
    const entryId = (read.body as { proposal: { collectionEntries: Array<{ id: string }> } }).proposal.collectionEntries[0].id;
    expect(await proposals.commercialProposalSave(userA, { documentEntry: { proposalId, collectionEntryId: entryId } }))
      .toMatchObject({ status: 200, body: { document: { kind: 'receipt', invoiceId } } });
    expect((await collect('100.00', 'change-refund-' + run, 'refund')).status).toBe(200);
    expect((await collect('900.01', 'change-refund-excess-' + run, 'refund')).status).toBe(409);
  });

  it('revises an accepted proposal, and only one of two competing revisions can replace it', async () => {
    const revised = await proposals.commercialProposalRevise(userA, { id });
    const draft = (revised.body as { proposal: { id: string; version: number; status: string; supersedesId: string } }).proposal;
    expect(draft).toMatchObject({ version: 2, status: 'draft', supersedesId: id });
    const original = await pool.query<{ status: string }>('select status from crm.commercial_proposals where id = $1', [id]);
    expect(original.rows[0].status).toBe('accepted');
    // A second revise is allowed: a draft can be abandoned, and a refused one would block the
    // proposal forever because there is no delete. The invariant is one *successor*, enforced when a
    // revision is issued, so this refusal is the interesting one.
    const competing = await proposals.commercialProposalRevise(userA, { id });
    const competingId = (competing.body as { proposal: { id: string } }).proposal.id;
    expect((await proposals.commercialProposalSave(userA, { id: draft.id, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalSave(userA, { id: competingId, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalIssue(userA, { id: draft.id })).status).toBe(200);
    expect(await proposals.commercialProposalIssue(userA, { id: competingId })).toMatchObject({
      status: 409, body: { code: 'revision_conflict' },
    });
    // Nothing was written by the refused issue: the losing draft is still a draft with no number.
    const losing = await pool.query<{ status: string; reference: string | null }>(
      'select status, reference from crm.commercial_proposals where id = $1', [competingId]);
    expect(losing.rows[0]).toMatchObject({ status: 'draft', reference: null });
    const superseded = await pool.query<{ status: string; decided_at: Date }>(
      'select status, decided_at from crm.commercial_proposals where id = $1', [id]);
    expect(superseded.rows[0].status).toBe('superseded');
    expect(superseded.rows[0].decided_at).toBeInstanceOf(Date);
  });

  it('answers 404, not 409 or 200, when the client supplies an id another workspace owns', async () => {
    const refused = await proposals.commercialProposalSave(userB, {
      id, clientName: 'شركة تانية', tierId: 'start', addonIds: [], quote: quote(),
    });
    expect(refused).toMatchObject({ status: 404, body: { code: 'not_found' } });
  });

  it('never reads or edits another workspace proposal', async () => {
    expect((await proposals.commercialProposalGet(userB, { id })).status).toBe(404);
    expect((await proposals.commercialProposalIssue(userB, { id })).status).toBe(404);
    const listed = await proposals.commercialProposalsPage(userB, {});
    expect((listed.body as { proposals: unknown[] }).proposals).toHaveLength(0);
  });

  it('adds a package, a product and a service to the catalog, and reads them back', async () => {
    const kinds: Array<[string, string]> = [['package', 'start'], ['product', 'addon:branding'], ['service', 'addon:animation']];
    for (const [kind, sourceId] of kinds) {
      const saved = await proposals.commercialProposalSave(userA, { catalogEntry: { kind, sourceId } });
      expect(saved.status).toBe(200);
    }
    const page = await proposals.commercialProposalsPage(userA, { includeCatalog: true });
    const catalog = (page.body as { catalog: Array<{ kind: string; sourceId: string; priceEgp: number | null }> }).catalog;
    expect(catalog.map((entry) => `${entry.kind}:${entry.sourceId}`).sort()).toEqual([
      'package:start', 'product:addon:branding', 'service:addon:animation',
    ]);
    // The published figure comes from the price list, not from the catalog row.
    const plan = await pool.query<{ price_egp: number }>("select price_egp from crm.website_pricing_plans where id = 'start'");
    expect(catalog.find((entry) => entry.kind === 'package')).toMatchObject({ priceEgp: Number(plan.rows[0].price_egp) });
  });

  it('refuses a source that is not on the published price list', async () => {
    const missing = await proposals.commercialProposalSave(userA, { catalogEntry: { kind: 'package', sourceId: 'no-such-plan' } });
    expect(missing).toMatchObject({ status: 400, body: { code: 'bad_source' } });
    const badKind = await proposals.commercialProposalSave(userA, { catalogEntry: { kind: 'licence', sourceId: 'start' } });
    expect(badKind).toMatchObject({ status: 400, body: { code: 'invalid_catalog' } });
  });

  it('saving the same source twice keeps one entry with the same id', async () => {
    const first = await proposals.commercialProposalSave(userA, { catalogEntry: { kind: 'product', sourceId: 'addon:branding' } });
    const second = await proposals.commercialProposalSave(userA, { catalogEntry: { kind: 'product', sourceId: 'addon:branding' } });
    const firstId = (first.body as { catalogEntry: { id: string } }).catalogEntry.id;
    expect((second.body as { catalogEntry: { id: string } }).catalogEntry.id).toBe(firstId);
    const rows = await pool.query<{ count: string }>(
      'select count(*)::text as count from crm.commercial_catalog_entries where workspace_id = $1 and kind = $2 and source_id = $3',
      [userA.uid, 'product', 'addon:branding']);
    expect(rows.rows[0].count).toBe('1');
  });

  it('leaves an entry out of the picker when its published source is gone', async () => {
    await pool.query(
      `insert into crm.commercial_catalog_entries (id, workspace_id, kind, source_id) values ($1, $2, 'package', 'retired-plan')`,
      [randomUUID(), userA.uid]);
    const page = await proposals.commercialProposalsPage(userA, { includeCatalog: true });
    const catalog = (page.body as { catalog: Array<{ sourceId: string }> }).catalog;
    expect(catalog.map((entry) => entry.sourceId)).not.toContain('retired-plan');
    await pool.query("delete from crm.commercial_catalog_entries where workspace_id = $1 and source_id = 'retired-plan'", [userA.uid]);
  });

  it('keeps one workspace catalog out of another', async () => {
    const theirs = await proposals.commercialProposalSave(userB, { catalogEntry: { kind: 'package', sourceId: 'start' } });
    const theirsId = (theirs.body as { catalogEntry: { id: string } }).catalogEntry.id;
    const mine = await proposals.commercialProposalsPage(userA, { includeCatalog: true });
    const catalog = (mine.body as { catalog: Array<{ id: string }> }).catalog;
    expect(catalog.map((entry) => entry.id)).not.toContain(theirsId);
    expect(catalog.length).toBeGreaterThan(0);
  });

  it('returns the whole catalog on a one-row proposal page', async () => {
    for (const clientName of ['عميل أ', 'عميل ب', 'عميل ج']) {
      const saved = await proposals.commercialProposalSave(userA, {
        clientName, tierId: 'start', addonIds: [], extraPages: 0, quote: tierOnlyQuote(),
      });
      expect(saved.status).toBe(200);
    }
    const page = await proposals.commercialProposalsPage(userA, { includeCatalog: true, limit: 1 });
    const body = page.body as { proposals: unknown[]; catalog: unknown[]; hasMore: boolean };
    expect(body.proposals).toHaveLength(1);
    expect(body.hasMore).toBe(true);
    expect(body.catalog.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps search filters on every proposal cursor page', async () => {
    const needle = 'Cursor search ' + run;
    for (const suffix of ['older-a', 'older-b', 'older-c']) {
      const saved = await proposals.commercialProposalSave(userA, {
        clientName: needle + ' ' + suffix, tierId: 'start', addonIds: [], extraPages: 0, quote: tierOnlyQuote(),
      });
      expect(saved.status).toBe(200);
    }
    const first = await proposals.commercialProposalsPage(userA, { search: needle, limit: 1 });
    // The HTTP boundary serializes PostgreSQL timestamps to ISO strings before the client sends
    // the cursor back. Exercise that same contract when calling the handler directly here.
    const firstBody = JSON.parse(JSON.stringify(first.body)) as {
      proposals: Array<{ id: string; clientName: string }>;
      hasMore: boolean;
      nextCursor: { updatedAt: string; id: string } | null;
    };
    expect(firstBody.proposals).toHaveLength(1);
    expect(firstBody.proposals[0].clientName).toContain(needle);
    expect(firstBody.hasMore).toBe(true);
    expect(firstBody.nextCursor).not.toBeNull();

    const second = await proposals.commercialProposalsPage(userA, {
      search: needle, limit: 1, cursor: firstBody.nextCursor,
    });
    const secondBody = JSON.parse(JSON.stringify(second.body)) as { proposals: Array<{ id: string; clientName: string }> };
    expect(secondBody.proposals).toHaveLength(1);
    expect(secondBody.proposals[0].clientName).toContain(needle);
    expect(secondBody.proposals[0].id).not.toBe(firstBody.proposals[0].id);
  });

  it('records the workspace user as the approver, which is why approval is a sign-off and not a second pair of eyes', async () => {
    const saved = await proposals.commercialProposalSave(userA, {
      clientName: 'شركة الاعتماد', tierId: 'start', addonIds: [], extraPages: 0, quote: tierOnlyQuote(),
    });
    const draftId = (saved.body as { proposal: { id: string } }).proposal.id;
    const approved = await proposals.commercialProposalSave(userA, { id: draftId, internalApproval: true });
    expect(approved.status).toBe(200);
    const proposal = (approved.body as { proposal: { internalApprovedBy: string | null; internalApprovedAt: string | null } }).proposal;
    expect(proposal.internalApprovedBy).toBe(userA.uid);
    expect(proposal.internalApprovedAt).not.toBeNull();
  });
});
