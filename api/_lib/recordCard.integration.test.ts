import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;

/** The summary behind a record's name (BR-63): the facts of each kind, inside one workspace only. */
describe.skipIf(!databaseUrl)('record summary cards (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `card-a-${run}`;
  const wsB = `card-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let cards: typeof import('./recordCard');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    cards = await import('./recordCard');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, userA.email, wsB, userB.email]);
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [`${wsA}-sec`, wsA]);
    await pool.query(
      `insert into crm.commercial_proposals (id, workspace_id, client_name, tier_id, addon_ids, extra_pages, currency, language,
         discount_kind, subtotal_egp, discount_egp, total_egp, validity_days, quote, created_by, status, reference, issued_at)
       values ($1, $2, 'فندق النيل', 'start', '{}', 0, 'EGP', 'ar', 'none', 12900, 0, 12900, 14, '{}'::jsonb, $2, 'issued', 'CP-1', '2027-01-01T10:00:00Z')`,
      [`${wsA}-p`, wsA],
    );
    await pool.query(
      "insert into crm.delivery_projects (id, workspace_id, name, client_name, status, health, created_by_uid) values ($1, $2, 'موقع الفندق', 'فندق النيل', 'in_progress', 'unknown', $2)",
      [`${wsA}-d`, wsA],
    );
    await pool.query("insert into crm.competitors (id, workspace_id, display_name, normalized_name, positioning) values ($1, $2, 'Diafa', 'diafa', 'برنامج فنادق')", [`${wsA}-c`, wsA]);
    await pool.query(
      `insert into crm.competitor_pricing_observations (id, workspace_id, competitor_id, price_unit, amount_min, currency)
       values ($1, $2, $3, 'one_time', 9000, 'EGP'), ($1 || '-m', $2, $3, 'monthly', 3299, 'EGP')`,
      [`${wsA}-o`, wsA, `${wsA}-c`],
    );
    await pool.query(
      "insert into crm.ideas (id, workspace_id, title, summary, sector_id, priority, status) values ($1, $2, 'حجز مباشر', 'ملخص', $3, 70, 'validated')",
      [`${wsA}-i`, wsA, `${wsA}-sec`],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      await (await import('./db')).closeDbPool();
    }
  });

  const card = async (user: typeof userA, kind: string, id: string) => cards.recordCard(user, { kind, id });

  it('reads each kind with its status and the facts that are filled in', async () => {
    expect((await card(userA, 'proposal', `${wsA}-p`)).body).toMatchObject({
      card: {
        name: 'CP-1',
        status: 'issued',
        facts: [
          { field: 'reference', value: 'CP-1' },
          { field: 'client', value: 'فندق النيل' },
          { field: 'total', value: 12900, type: 'money' },
          { field: 'issued_on', value: '2027-01-01' },
          { field: 'valid_until', value: '2027-01-15' },
        ],
      },
    });
    // Unknown health and empty counts are left out rather than shown as nothing.
    expect((await card(userA, 'project', `${wsA}-d`)).body).toMatchObject({
      card: { name: 'موقع الفندق', status: 'in_progress', facts: [{ field: 'client', value: 'فندق النيل' }] },
    });
    expect((await card(userA, 'competitor', `${wsA}-c`)).body).toMatchObject({
      card: {
        name: 'Diafa',
        facts: [
          { field: 'positioning', value: 'برنامج فنادق' },
          { field: 'prices', value: 2 },
          { field: 'lowest_one_time', value: 9000 },
          { field: 'last_price_on' },
        ],
      },
    });
    expect((await card(userA, 'idea', `${wsA}-i`)).body).toMatchObject({
      card: { name: 'حجز مباشر', status: 'validated', facts: [{ field: 'market', value: 'فنادق' }, { field: 'priority', value: 70 }] },
    });
  });

  it('answers not found from another workspace, and refuses an unknown kind', async () => {
    for (const [kind, id] of [['proposal', `${wsA}-p`], ['project', `${wsA}-d`], ['competitor', `${wsA}-c`], ['idea', `${wsA}-i`]]) {
      expect(await card(userB, kind!, id!)).toMatchObject({ status: 404, body: { code: 'not_found' } });
    }
    expect(await card(userA, 'company', 'x')).toMatchObject({ status: 400, body: { code: 'bad_kind' } });
    expect(await card(userA, 'idea', '')).toMatchObject({ status: 400, body: { code: 'no_id' } });
  });
});
