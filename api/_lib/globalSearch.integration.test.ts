import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The palette's record search against a real database.
 *
 * The point of this file is the negative case: a name that exists only in another workspace must
 * come back empty. It is asserted against PostgreSQL rather than against a fake client because the
 * predicate lives in the query - if it ever moved into a JavaScript filter over a wider read, this
 * suite would still pass on a fake and fail here.
 */
integration('global search workspace isolation', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `gs-a-${run}`;
  const wsB = `gs-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  const bOnlyCompany = `Bonly Realty ${run}`;
  const bOnlyContact = `Bonly Contact ${run}`;
  const aOnlyCompany = `Aonly Realty ${run}`;
  let mod: typeof import('./db');
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    mod = await import('./db');
    pool = mod.getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)', [
      wsA,
      `${wsA}@example.invalid`,
      wsB,
      `${wsB}@example.invalid`,
    ]);
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, name_en, normalized_name, search_text, sector_id, country_id, is_deleted)
       values ($1,$2,$3,$4,$5,$6,'s','c',false), ($7,$8,$9,$10,$11,$12,'s','c',true)`,
      [
        `${wsA}-company`,
        wsA,
        aOnlyCompany,
        aOnlyCompany,
        aOnlyCompany.toLowerCase(),
        aOnlyCompany.toLowerCase(),
        `${wsA}-deleted-company`,
        wsA,
        `${bOnlyCompany} deleted`,
        `${bOnlyCompany} deleted`,
        `${bOnlyCompany} deleted`.toLowerCase(),
        `${bOnlyCompany} deleted`.toLowerCase(),
      ],
    );
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, name_en, normalized_name, search_text, sector_id, country_id, is_deleted)
       values ($1,$2,$3,$4,$5,$6,'s','c',false)`,
      [`${wsB}-company`, wsB, bOnlyCompany, bOnlyCompany, bOnlyCompany.toLowerCase(), bOnlyCompany.toLowerCase()],
    );
    await pool.query(
      'insert into crm.contacts (id, workspace_id, company_id, full_name) values ($1,$2,$3,$4)',
      [`${wsB}-contact`, wsB, `${wsB}-company`, bOnlyContact],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.contacts where workspace_id = any($1)', [[wsA, wsB]]);
    await pool.query('delete from crm.companies where workspace_id = any($1)', [[wsA, wsB]]);
    await pool.query('delete from crm.workspaces where id = any($1)', [[wsA, wsB]]);
    await pool.end();
  });

  const search = async (user: typeof userA, query: string) => {
    const result = await mod.runGlobalSearch(user, { query });
    return (result.body as { results: Array<{ type: string; id: string; label: string; companyId: string | null }> }).results;
  };

  it('returns nothing when the only match belongs to another workspace', async () => {
    expect(await search(userA, bOnlyCompany)).toEqual([]);
    expect(await search(userA, bOnlyContact)).toEqual([]);
  });

  it('returns the company and the contact to the workspace that owns them', async () => {
    const results = await search(userB, bOnlyCompany);
    expect(results.map((row) => row.type).sort()).toEqual(['company', 'contact']);
    expect(results.find((row) => row.type === 'contact')?.companyId).toBe(`${wsB}-company`);
  });

  it('finds the caller’s own record and never the other workspace’s', async () => {
    const results = await search(userA, aOnlyCompany);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ type: 'company', id: `${wsA}-company` });
  });

  it('does not return a soft-deleted record', async () => {
    expect(await search(userA, `${bOnlyCompany} deleted`)).toEqual([]);
  });

  it('finds an Arabic name typed with a different letter form', async () => {
    const id = `${wsA}-arabic-${run}`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, name_en, normalized_name, search_text, sector_id, country_id)
       values ($1,$2,'شركة الأقصر','Luxor Company',$3,$4,'s','c')`,
      [id, wsA, 'شركه الاقصر luxor company', 'شركه الاقصر luxor company'],
    );
    try {
      const results = await search(userA, 'الاقصر');
      expect(results.map((row) => row.id)).toContain(id);
    } finally {
      await pool.query('delete from crm.companies where id = $1', [id]);
    }
  });
});
