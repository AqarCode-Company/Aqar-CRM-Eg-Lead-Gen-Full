import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * BR-74: the market and the place in the header narrow the activities list and the dashboard figures,
 * by the activity's or deal's company, the same rule as the companies list.
 */
integration('activities and dashboard in the header scope (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `actscope-a-${run}`;
  const other = `actscope-b-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const id = (name: string, owner = ws) => `${owner}-${name}`;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let db: typeof import('./db');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    db = await import('./db');
    pool = db.getDbPool();
    for (const owner of [ws, other]) {
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [owner, `${owner}@example.invalid`]);
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values
           ($5, $4, 'proptech', 'ع', 'Proptech', 'business', null),
           ($1, $4, 'hospitality', 'ض', 'Hospitality', 'niche', $5),
           ($2, $4, 'hotels', 'ف', 'Hotels', 'type', $1),
           ($3, $4, 'hostel', 'ه', 'Hostels', 'type', $1)`,
        [id('niche', owner), id('hotel', owner), id('hostel', owner), owner, id('business', owner)],
      );
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [id('eg', owner), owner],
      );
      await pool.query(
        `insert into crm.regions (id, workspace_id, country_id, level, name_ar, name_en, normalized_name) values
           ($1, $3, $4, 'governorate', 'القاهرة', 'Cairo', 'cairo'),
           ($2, $3, $4, 'governorate', 'أسوان', 'Aswan', 'aswan')`,
        [id('cairo', owner), id('aswan', owner), owner, id('eg', owner)],
      );
      for (const [name, sector, gov] of [
        ['hotel-cairo', 'hotel', 'cairo'],
        ['hostel-cairo', 'hostel', 'cairo'],
        ['hostel-aswan', 'hostel', 'aswan'],
      ] as const) {
        await pool.query(
          'insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, governorate_id) values ($1, $2, $3, $4, $5, $6)',
          [id(name, owner), owner, name, id(sector, owner), id('eg', owner), id(gov, owner)],
        );
        await pool.query(
          `insert into crm.activities (id, workspace_id, company_id, type, occurred_at, due_at, is_completed)
           values ($1, $2, $3, 'call', now() - interval '1 day', now() - interval '1 hour', false)`,
          [id(`act-${name}`, owner), owner, id(name, owner)],
        );
      }
    }
  });

  const listed = async (body: Record<string, unknown>) => {
    const result = await db.runActivitiesList(user, body);
    expect(result.status).toBe(200);
    return ((result.body as { activities: Array<{ id: string }> }).activities).map((doc) => doc.id).sort();
  };

  it('lists every activity of the workspace when nothing is picked, and none of another', async () => {
    expect(await listed({})).toEqual([id('act-hostel-aswan'), id('act-hostel-cairo'), id('act-hotel-cairo')]);
  });

  it('narrows to a type, a niche and a place', async () => {
    expect(await listed({ market: id('hostel') })).toEqual([id('act-hostel-aswan'), id('act-hostel-cairo')]);
    expect(await listed({ market: id('niche') })).toHaveLength(3);
    expect(await listed({ market: id('hostel'), place: id('cairo') })).toEqual([id('act-hostel-cairo')]);
  });

  it('lists open follow-ups due before the boundary only', async () => {
    const before = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    expect(await listed({ mode: 'follow-ups', before, market: id('hostel') })).toEqual([]);
    expect(await listed({ mode: 'follow-ups', before: new Date().toISOString(), market: id('hostel') })).toHaveLength(2);
  });

  it('refuses a boundary that is not a date', async () => {
    await expect(db.runActivitiesList(user, { mode: 'follow-ups', before: 'soon' })).rejects.toMatchObject({ status: 400 });
  });

  it('never reaches another workspace through a picked market', async () => {
    expect(await listed({ market: id('hostel', other) })).toEqual([]);
  });

  it('counts the dashboard companies inside the scope', async () => {
    const now = new Date();
    const window = {
      weekAgo: new Date(now.getTime() - 7 * 864e5).toISOString(),
      startOfToday: new Date(now.getTime() - 864e5).toISOString(),
      endOfToday: new Date(now.getTime() + 864e5).toISOString(),
      next7Days: new Date(now.getTime() + 8 * 864e5).toISOString(),
    };
    const total = async (scope: Record<string, unknown>) =>
      ((await db.runDashboard(user, { ...window, ...scope } as never)).body as { totalCompanies: number; overdueCount: number });
    expect((await total({})).totalCompanies).toBe(3);
    expect(await total({ market: id('hostel') })).toMatchObject({ totalCompanies: 2 });
    expect(await total({ market: id('hostel'), place: id('aswan') })).toMatchObject({ totalCompanies: 1 });
  });
});
