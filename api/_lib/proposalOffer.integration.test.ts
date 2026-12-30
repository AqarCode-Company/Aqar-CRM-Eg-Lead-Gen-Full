import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * A proposal priced from a market package and a dated offer (BR-60), against the real schema: the
 * saving is worked out from the records, a quote that claims more is refused, an offer that has
 * ended, is full or belongs to another package is refused, and the cap holds at issue.
 */
integration('proposals priced from a package and an offer (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `offer-ws-a-${run}`;
  const wsB = `offer-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  const sector = `${wsA}_sec_hotels`;
  const pkg = `${wsA}_pkg_whatsapp`;
  const other = `${wsA}_pkg_other`;
  const promo = `${wsA}_promo_first`;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let proposals: typeof import('./commercialProposals');
  const price = { start: 0, seo: 0, integrations: 0 };

  const quote = (discount: number | null, validityDays = 3) => {
    const subtotal = price.start + price.seo + price.integrations;
    return {
      currency: 'EGP',
      lines: [
        { id: 'tier:start', label: 'موقع بداية', amount: price.start, kind: 'tier' },
        { id: 'addon:seo-onpage', label: 'سيو', amount: price.seo, kind: 'addon', unit: 'per_project' },
        { id: 'addon:integrations', label: 'ربط', amount: price.integrations, kind: 'addon', unit: 'per_integration' },
      ],
      subtotal,
      discount: discount === null ? null : { kind: 'amount', value: discount, reason: 'باقة + عرض', actor: 'الباقة' },
      total: subtotal - (discount ?? 0),
      validityDays,
      notes: [],
    };
  };
  const draft = (extra: Record<string, unknown>) => ({
    clientName: 'فندق الاختبار',
    tierId: 'start',
    addonIds: ['addon:seo-onpage', 'addon:integrations'],
    extraPages: 0,
    ...extra,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    proposals = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, `${wsA}@example.invalid`, wsB, `${wsB}@example.invalid`]);
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [sector, wsA]);
    await pool.query(
      `insert into crm.price_packages (id, workspace_id, sector_id, code, name_ar, name_en, plan_id, addon_ids, price_egp, floor_egp, delivery_days)
       values ($1, $3, $4, 'whatsapp', 'طلب بالواتساب', 'WhatsApp', 'start', array['addon:seo-onpage','addon:integrations'], 19500, 15000, 16),
              ($2, $3, $4, 'other', 'تانية', 'Other', 'start', array['addon:seo-onpage'], 15000, 9000, 10)`,
      [pkg, other, wsA, sector],
    );
    await pool.query(
      `insert into crm.price_promotions (id, workspace_id, sector_id, package_id, code, name_ar, kind, value, starts_on, ends_on, max_uses)
       values ($1, $2, $3, null, 'first', 'أول فنادق', 'percent', 20, current_date - 1, current_date + 5, 1),
              ($1 || '-ended', $2, $3, null, 'ended', 'خلص', 'percent', 10, current_date - 30, current_date - 1, null),
              ($1 || '-other', $2, $3, $4, 'for-other', 'للتانية', 'percent', 10, current_date - 1, current_date + 30, null)`,
      [promo, wsA, sector, other],
    );
    const plans = await pool.query<{ id: string; price_egp: number }>(
      "select id, price_egp from crm.website_pricing_plans where id = 'start' union all select id, price_egp from crm.website_pricing_addons where id in ('addon:seo-onpage','addon:integrations')",
    );
    for (const row of plans.rows) {
      if (row.id === 'start') price.start = Number(row.price_egp);
      if (row.id === 'addon:seo-onpage') price.seo = Number(row.price_egp);
      if (row.id === 'addon:integrations') price.integrations = Number(row.price_egp);
    }
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  const parts = () => price.start + price.seo + price.integrations;

  it('stores a package with its saving, and refuses a quote that claims more', async () => {
    const saving = parts() - 19500;
    const saved = await proposals.commercialProposalSave(userA, draft({ packageId: pkg, quote: quote(saving) }));
    expect(saved.status).toBe(200);
    expect((saved.body as { proposal: { total: number; packageId: string; promotionId: string | null } }).proposal).toMatchObject({
      total: 19500,
      packageId: pkg,
      promotionId: null,
    });

    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, quote: quote(saving + 1000) }))).toMatchObject({
      status: 409,
      body: { code: 'offer_discount_mismatch' },
    });
    // A package whose add-on was left off the quote is not that package.
    const short = { ...quote(null), lines: quote(null).lines.slice(0, 2), subtotal: price.start + price.seo, total: price.start + price.seo };
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, addonIds: ['addon:seo-onpage'], quote: short }))).toMatchObject({
      status: 400,
      body: { code: 'package_mismatch' },
    });
    // Another workspace cannot use it.
    expect(await proposals.commercialProposalSave(userB, draft({ packageId: pkg, quote: quote(saving) }))).toMatchObject({
      status: 400,
      body: { code: 'bad_package' },
    });
  });

  it('adds a running offer on the package price, within the offer days and the package floor', async () => {
    const amount = parts() - 19500 + 19500 * 0.2;
    const saved = await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: promo, quote: quote(amount) }));
    expect(saved.status).toBe(200);
    const proposal = (saved.body as { proposal: { id: string; total: number; promotionId: string } }).proposal;
    expect(proposal).toMatchObject({ total: 15600, promotionId: promo });

    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: promo, quote: quote(amount, 30) }))).toMatchObject({
      status: 400,
      body: { code: 'validity_past_offer' },
    });
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: `${promo}-ended`, quote: quote(amount) }))).toMatchObject({
      status: 409,
      body: { code: 'offer_not_running' },
    });
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: `${promo}-other`, quote: quote(amount) }))).toMatchObject({
      status: 400,
      body: { code: 'offer_not_for_package' },
    });

    // The cap is one client: the first issue takes it, and the next proposal is refused at save and at issue.
    expect((await proposals.commercialProposalSave(userA, { id: proposal.id, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalIssue(userA, { id: proposal.id })).status).toBe(200);
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: promo, quote: quote(amount) }))).toMatchObject({
      status: 409,
      body: { code: 'offer_used_up' },
    });
  });

  it('refuses an offer that would take the package under its floor', async () => {
    await pool.query("update crm.price_packages set floor_egp = 18000 where id = $1", [pkg]);
    await pool.query("update crm.price_promotions set max_uses = null where id = $1", [promo]);
    const amount = parts() - 19500 + 19500 * 0.2;
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: promo, quote: quote(amount) }))).toMatchObject({
      status: 400,
      body: { code: 'below_package_floor' },
    });
  });

  it('lists only the proposals of clients in the market chosen in the header', async () => {
    const company = `${wsA}_c_hotel`;
    await pool.query(
      "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
      [`${wsA}_eg`, wsA],
    );
    await pool.query(
      "insert into crm.companies (id, workspace_id, sector_id, country_id, name_ar, normalized_name) values ($1, $2, $3, $4, 'فندق', 'فندق')",
      [company, wsA, sector, `${wsA}_eg`],
    );
    const saved = await proposals.commercialProposalSave(userA, draft({ companyId: company, quote: quote(null) }));
    expect(saved.status).toBe(200);
    const id = (saved.body as { proposal: { id: string } }).proposal.id;
    const ids = async (scope: Record<string, string>) =>
      ((await proposals.commercialProposalsPage(userA, { limit: 100, ...scope })).body as { proposals: { id: string }[] }).proposals.map(
        (row) => row.id,
      );

    const all = await ids({});
    expect(all).toContain(id);
    expect(all.length).toBeGreaterThan(1);
    // Under the market, only the proposal tied to a client of that market; one with no client drops out.
    expect(await ids({ market: sector })).toEqual([id]);
    expect(await ids({ market: `${wsB}_sec_other` })).toEqual([]);
  });

  it('takes an offer filed under the niche on a package of a type inside it, and refuses another market (BR-73)', async () => {
    const niche = `${wsA}_sec_stays`;
    const clinics = `${wsA}_sec_clinics`;
    await pool.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values
         ($4, $3, 'proptech', 'تقنية عقارية', 'PropTech', 'business', null),
         ($1, $3, 'stays', 'إقامة', 'Stays', 'niche', $4), ($2, $3, 'clinics', 'عيادات', 'Clinics', 'type', null)`,
      [niche, clinics, wsA, `${wsA}_sec_proptech`],
    );
    await pool.query('update crm.sectors set parent_id = $1 where id = $2', [niche, sector]);
    await pool.query(
      `insert into crm.price_promotions (id, workspace_id, sector_id, package_id, code, name_ar, kind, value, starts_on, ends_on, max_uses)
       values ($1 || '-niche', $2, $3, null, 'niche', 'كل الإقامة', 'amount', 500, current_date - 1, current_date + 30, null),
              ($1 || '-clinics', $2, $4, null, 'clinics', 'عيادات', 'amount', 500, current_date - 1, current_date + 30, null)`,
      [promo, wsA, niche, clinics],
    );
    const discount = parts() - 19500 + 500;
    const saved = await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: `${promo}-niche`, quote: quote(discount) }));
    expect(saved.status).toBe(200);
    expect(await proposals.commercialProposalSave(userA, draft({ packageId: pkg, promotionId: `${promo}-clinics`, quote: quote(discount) }))).toMatchObject({
      status: 400,
      body: { code: 'offer_not_for_package' },
    });
  });
});
