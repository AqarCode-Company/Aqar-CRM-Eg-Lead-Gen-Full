import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('the market and place a list is read for (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `scope-a-${run}`;
  const other = `scope-b-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const id = (name: string) => `${ws}-${name}`;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let read: (scope: { market?: string; place?: string }) => Promise<string[]>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    const { scopeClauses } = await import('./scope');
    pool = db.getDbPool();
    read = async (scope) => {
      const params: unknown[] = [user.uid];
      const clauses = scopeClauses(scope, 'c', (value) => `$${params.push(value)}`);
      const rows = await pool.query<{ id: string }>(
        `select c.id from crm.companies c where ${['c.workspace_id = $1', ...clauses].join(' and ')} order by c.id`,
        params,
      );
      return rows.rows.map((row) => row.id.replace(`${ws}-`, ''));
    };

    for (const owner of [ws, other]) {
      const key = (name: string) => `${owner}-${name}`;
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [
        owner,
        `${owner}@example.invalid`,
      ]);
      for (const [name, level, parent] of [
        ['proptech', 'business', null],
        ['stays', 'niche', 'proptech'],
        ['hotels', 'type', 'stays'],
        ['travel', 'type', null],
      ] as const) {
        await pool.query(
          'insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values ($1, $2, $3, $3, $3, $4, $5)',
          [key(name), owner, name, level, parent ? key(parent) : null],
        );
      }
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [key('eg'), owner],
      );
      for (const [name, level, parent, direction] of [
        ['alex', 'governorate', null, 'north'],
        ['luxor', 'governorate', null, 'south'],
        ['montaza', 'city', 'alex', null],
        ['mamoura', 'area', 'montaza', null],
      ] as const) {
        await pool.query(
          'insert into crm.regions (id, workspace_id, country_id, name_ar, name_en, level, parent_id, direction) values ($1, $2, $3, $4, $4, $5, $6, $7)',
          [key(name), owner, key('eg'), name, level, parent ? key(parent) : null, direction],
        );
      }
      for (const [name, sector, governorate, area] of [
        ['c1', 'hotels', 'alex', null],
        ['c2', 'travel', 'luxor', null],
        ['c3', 'hotels', null, 'mamoura'],
      ] as const) {
        await pool.query(
          'insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, governorate_id, area_id) values ($1, $2, $3, $4, $5, $6, $7)',
          [key(name), owner, name, key(sector), key('eg'), governorate && key(governorate), area && key(area)],
        );
      }
    }
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('reads the pipeline and the contacts of the companies in the market and the place', async () => {
    const { runBoard, runContactsPage } = await import('./db');
    for (const name of ['c1', 'c2', 'c3']) {
      await pool.query(
        "insert into crm.opportunities (id, workspace_id, company_id, company_name, sector_id, title, stage_code) values ($1, $2, $3, $4, $5, $4, 'new')",
        [id(`o-${name}`), ws, id(name), name, id('hotels')],
      );
      await pool.query(
        'insert into crm.contacts (id, workspace_id, company_id, full_name) values ($1, $2, $3, $4)',
        [id(`p-${name}`), ws, id(name), name],
      );
    }
    const board = async (scope: object) => {
      const { opportunities, companies } = (await runBoard(user, scope)).body as Record<string, { id: string }[]>;
      const ids = (rows: { id: string }[]) => rows.map((row) => row.id.replace(`${ws}-`, '')).sort();
      expect(ids(opportunities)).toEqual(ids(companies).map((name) => `o-${name}`));
      return ids(companies);
    };
    const contacts = async (scope: object) => {
      const { items, totalCount } = (await runContactsPage(user, scope)).body as {
        items: { id: string }[];
        totalCount: number;
      };
      expect(totalCount).toBe(items.length);
      return items.map((row) => row.id.replace(`${ws}-p-`, '')).sort();
    };
    for (const list of [board, contacts]) {
      expect(await list({})).toEqual(['c1', 'c2', 'c3']);
      expect(await list({ market: id('hotels') })).toEqual(['c1', 'c3']);
      expect(await list({ place: id('alex') })).toEqual(['c1', 'c3']);
      expect(await list({ market: id('travel'), place: `${id('eg')}:south` })).toEqual(['c2']);
      expect(await list({ place: `${other}-alex` })).toEqual([]);
    }
  });

  it('reads the competitors that work in the place, or over an area that holds it', async () => {
    const { runCompetitorsPage } = await import('./db');
    for (const [name, countryCode, presence] of [
      ['national', 'EG', { country_id: id('eg') }],
      ['alex', 'EG', { country_id: id('eg'), governorate_id: id('alex') }],
      ['mamoura', 'EG', { area_id: id('mamoura') }],
      ['luxor', 'EG', { country_id: id('eg'), governorate_id: id('luxor') }],
      ['unplaced', 'EG', null],
      ['abroad', 'SA', null],
    ] as const) {
      await pool.query(
        'insert into crm.competitors (id, workspace_id, display_name, normalized_name, country_code) values ($1, $2, $3, $3, $4)',
        [id(name), ws, name, countryCode],
      );
      if (presence) {
        const place: Record<string, string> = presence;
        await pool.query(
          `insert into crm.competitor_market_presence (id, workspace_id, competitor_id, country_id, governorate_id, area_id)
           values ($1, $2, $1, $3, $4, $5)`,
          [id(name), ws, place.country_id ?? null, place.governorate_id ?? null, place.area_id ?? null],
        );
      }
    }
    const competitors = async (place: string) => {
      const { items, totalCount } = (await runCompetitorsPage(user, { filters: { place } })).body as {
        items: { id: string }[];
        totalCount: number;
      };
      expect(totalCount).toBe(items.length);
      return items.map((row) => row.id.replace(`${ws}-`, '')).sort();
    };
    expect(await competitors('')).toEqual(['abroad', 'alex', 'luxor', 'mamoura', 'national', 'unplaced']);
    // Where it works is unknown for "unplaced", so it is listed under its country and nowhere narrower.
    expect(await competitors(id('eg'))).toEqual(['alex', 'luxor', 'mamoura', 'national', 'unplaced']);
    expect(await competitors(id('alex'))).toEqual(['alex', 'mamoura', 'national']);
    expect(await competitors(id('montaza'))).toEqual(['alex', 'mamoura', 'national']);
    expect(await competitors(id('luxor'))).toEqual(['luxor', 'national']);
    expect(await competitors(`${id('eg')}:north`)).toEqual(['alex', 'mamoura', 'national']);
    expect(await competitors(`${other}-alex`)).toEqual([]);
  });

  it('narrows the competitor overview and insights to the place and the market', async () => {
    // The competitors of the case above are in place; these findings and needs belong to them and to a market.
    const { runCompetitorOverview, runMarketInsights } = await import('./db');
    await pool.query(
      `insert into crm.competitor_findings (id, workspace_id, competitor_id, title) values
         ($1 || 'f1', $2, $1 || 'alex', 'alex finding'), ($1 || 'f2', $2, $1 || 'luxor', 'luxor finding')`,
      [`${ws}-`, ws],
    );
    await pool.query(
      `insert into crm.market_needs (id, workspace_id, need, sector_id) values
         ($1 || 'n1', $2, 'hotel need', $1 || 'hotels'), ($1 || 'n2', $2, 'travel need', $1 || 'travel')`,
      [`${ws}-`, ws],
    );
    const overview = async (scope: Record<string, string>) =>
      (await runCompetitorOverview(user, scope)).body as {
        totals: { competitors: number };
        findings: { byStatus: Record<string, number> };
        openNeeds: { bySeverity: Record<string, number> };
      };
    expect((await overview({})).totals.competitors).toBe(6);
    const alex = await overview({ place: id('alex') });
    expect(alex.totals.competitors).toBe(3);
    expect(alex.findings.byStatus).toEqual({ new: 1 });
    // Competitors carry no market, so the market narrows the needs and leaves the competitors.
    const hotels = await overview({ market: id('stays') });
    expect(hotels.totals.competitors).toBe(6);
    expect(hotels.openNeeds.bySeverity).toEqual({ medium: 1 });

    const insights = async (scope: Record<string, string>) =>
      (await runMarketInsights(user, scope)).body as {
        needs: { data: { need: string } }[];
        findings: { data: { title: string } }[];
        coverage: { openNeeds: number; openFindings: number };
      };
    const luxor = await insights({ place: id('luxor'), market: id('hotels') });
    expect(luxor.findings.map((row) => row.data.title)).toEqual(['luxor finding']);
    expect(luxor.needs.map((row) => row.data.need)).toEqual(['hotel need']);
    expect(luxor.coverage).toMatchObject({ openNeeds: 1, openFindings: 1 });
    expect((await insights({})).coverage).toMatchObject({ openNeeds: 2, openFindings: 2 });
  });

  it('draws a campaign audience from the market and place, and lists a campaign where it reaches', async () => {
    const campaigns = await import('./campaigns');
    const audience = async (scope: { market?: string; place?: string }) =>
      (
        (await campaigns.campaignSignals(user, scope)).body as { companies: { id: string }[] }
      ).companies.map((row) => row.id.replace(`${ws}-`, '')).sort();
    expect(await audience({})).toEqual(['c1', 'c2', 'c3']);
    expect(await audience({ market: id('hotels'), place: id('alex') })).toEqual(['c1', 'c3']);
    expect(await audience({ place: `${id('eg')}:south` })).toEqual(['c2']);

    const save = async (name: string, company: string) =>
      (
        await campaigns.saveCampaign(user, {
          name,
          steps: [{ channel: 'email', register: 'casual', body: 'Hello' }],
          targets: [{ companyId: id(company), channel: 'email', tier: 'A' }],
        })
      ).body as { id: string };
    const north = await save('North hotels', 'c3');
    const south = await save('South travel', 'c2');
    const listed = async (scope: { market?: string; place?: string }) =>
      ((await campaigns.listCampaigns(user, scope)).body as { campaigns: { id: string }[] }).campaigns
        .map((row) => row.id)
        .sort();
    expect(await listed({})).toEqual([north.id, south.id].sort());
    expect(await listed({ market: id('stays'), place: `${id('eg')}:north` })).toEqual([north.id]);
    expect(await listed({ place: id('luxor') })).toEqual([south.id]);
    expect(await listed({ market: `${other}-hotels` })).toEqual([]);
  });

  it('narrows competitors by the markets they work in, and keeps those with none under every market', async () => {
    const { competitorMarketsSet } = await import('./competitorMarkets');
    const { runCompetitorsPage } = await import('./db');
    for (const name of ['hotel-tech', 'clinic-soft', 'unknown']) {
      await pool.query(
        "insert into crm.competitors (id, workspace_id, display_name, normalized_name, country_code) values ($1, $2, $3, $3, 'EG')",
        [id(name), ws, name],
      );
    }
    expect((await competitorMarketsSet(user, { competitorId: id('hotel-tech'), sectorIds: [id('hotels')] })).status).toBe(200);
    // Another workspace's market is refused.
    expect((await competitorMarketsSet(user, { competitorId: id('clinic-soft'), sectorIds: [id('travel')] })).status).toBe(200);
    expect((await competitorMarketsSet(user, { competitorId: id('unknown'), sectorIds: [`${other}-hotels`] })).body).toMatchObject({
      code: 'bad_market',
    });
    const names = async (market: string) =>
      (
        (await runCompetitorsPage(user, { filters: { market }, pageSize: 100 })).body as {
          items: { data: { displayName: string } }[];
        }
      ).items
        .map((item) => item.data.displayName)
        .filter((name) => ['hotel-tech', 'clinic-soft', 'unknown'].includes(name))
        .sort();
    expect(await names('')).toEqual(['clinic-soft', 'hotel-tech', 'unknown']);
    expect(await names(id('hotels'))).toEqual(['hotel-tech', 'unknown']);
    expect(await names(id('stays'))).toEqual(['hotel-tech', 'unknown']);
    expect(await names(id('travel'))).toEqual(['clinic-soft', 'unknown']);

    // A competitor filed at the business works in every market under it.
    await competitorMarketsSet(user, { competitorId: id('hotel-tech'), sectorIds: [id('proptech')] });
    expect(await names(id('hotels'))).toEqual(['hotel-tech', 'unknown']);
    const audit = await pool.query(
      "select previous_values, new_values from crm.audit_logs where workspace_id = $1 and action = 'competitor.markets_set' and entity_id = $2 order by created_at desc limit 1",
      [ws, id('hotel-tech')],
    );
    expect(audit.rows[0]).toMatchObject({ previous_values: { markets: [id('hotels')] }, new_values: { markets: [id('proptech')] } });
    expect((await competitorMarketsSet({ ...user, uid: other }, { competitorId: id('hotel-tech'), sectorIds: [] })).status).toBe(404);
  });

  it('reads a business and a niche as every type under them', async () => {
    expect(await read({ market: id('proptech') })).toEqual(['c1', 'c3']);
    expect(await read({ market: id('stays') })).toEqual(['c1', 'c3']);
    expect(await read({ market: id('hotels') })).toEqual(['c1', 'c3']);
    expect(await read({ market: id('travel') })).toEqual(['c2']);
    expect(await read({})).toEqual(['c1', 'c2', 'c3']);
  });

  it('reads a country, a direction of it and a region, down to a company stored with its area alone', async () => {
    expect(await read({ place: id('eg') })).toEqual(['c1', 'c2', 'c3']);
    expect(await read({ place: `${id('eg')}:north` })).toEqual(['c1', 'c3']);
    expect(await read({ place: `${id('eg')}:south` })).toEqual(['c2']);
    expect(await read({ place: id('alex') })).toEqual(['c1', 'c3']);
    expect(await read({ place: id('montaza') })).toEqual(['c3']);
    expect(await read({ place: id('mamoura') })).toEqual(['c3']);
    expect(await read({ market: id('hotels'), place: `${id('eg')}:south` })).toEqual([]);
  });

  it('matches nothing for an id of another workspace', async () => {
    expect(await read({ market: `${other}-hotels` })).toEqual([]);
    expect(await read({ place: `${other}-eg:north` })).toEqual([]);
  });

  it('narrows the prospects funnel', async () => {
    const prospects = await import('./prospects');
    const overview = await prospects.prospectsOverview(user, { market: id('stays'), place: `${id('eg')}:north` });
    expect(overview.body).toMatchObject({ total: 2 });
  });

  it('reads how much of a place was worked, one level at a time', async () => {
    const { prospectsCoverage } = await import('./prospects');
    await pool.query("update crm.companies set website_status = 'none', phone = '0100' where workspace_id = $1", [ws]);
    // A finished call counts; a planned one and another workspace's do not.
    await pool.query(
      `insert into crm.activities (id, workspace_id, company_id, type, summary, occurred_at, is_completed)
       values ($1, $2, $3, 'call', 'x', now(), true), ($4, $2, $5, 'call', 'x', now(), false)`,
      [id('a1'), ws, id('c1'), id('a2'), id('c2')],
    );
    const parts = async (place: string) => {
      const { body } = await prospectsCoverage(user, { place });
      return body as { total: number; contacted: number; parts: Array<Record<string, unknown>> };
    };

    const everywhere = await parts('');
    expect(everywhere).toMatchObject({ total: 3, contacted: 1 });
    // The south is untouched and the north is already at half, so the south comes first.
    expect(everywhere.parts).toEqual([
      { place: `${id('eg')}:south`, direction: 'south', nameAr: 'مصر', nameEn: 'Egypt', total: 1, contacted: 0, need: 1, ready: 1, competitors: 2, score: 100 },
      { place: `${id('eg')}:north`, direction: 'north', nameAr: 'مصر', nameEn: 'Egypt', total: 2, contacted: 1, need: 2, ready: 1, competitors: 3, score: 100 },
    ]);

    expect((await parts(`${id('eg')}:north`)).parts).toMatchObject([{ place: id('alex'), direction: null, total: 2, contacted: 1 }]);

    // A city typed as text is a part with a name and nothing to open.
    await pool.query("update crm.companies set region_label = ' وسط ' where id = $1", [id('c1')]);
    expect((await parts(id('alex'))).parts).toMatchObject([
      { place: id('montaza'), total: 1, contacted: 0, ready: 1, competitors: 3 },
      { place: null, nameAr: 'وسط', total: 1, contacted: 1, ready: 0, competitors: null, score: 0 },
    ]);
    expect((await parts(id('montaza'))).parts).toMatchObject([{ place: id('mamoura'), total: 1 }]);

    // A note is not a conversation; a logged message is.
    const log = (name: string, channel: string) =>
      pool.query(
        "insert into crm.comms_events (id, workspace_id, channel, direction, occurred_at, company_id) values ($1, $2, $3, 'out', now(), $4)",
        [id(name), ws, channel, id('c2')],
      );
    await log('e1', 'note');
    expect(await parts('')).toMatchObject({ contacted: 1 });
    await log('e2', 'whatsapp');
    expect(await parts('')).toMatchObject({ contacted: 2 });

    expect(await parts(`${other}-eg`)).toMatchObject({ total: 0, parts: [] });
  });
});
