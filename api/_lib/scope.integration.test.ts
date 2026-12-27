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
});
