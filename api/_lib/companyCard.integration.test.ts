import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('the client summary card (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `card-a-${run}`;
  const other = `card-b-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let api: typeof import('./companyCard');
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    api = await import('./companyCard');
    for (const owner of [ws, other]) {
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [owner, `${owner}@example.invalid`]);
      await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [`${owner}-s`, owner]);
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [`${owner}-eg`, owner],
      );
      await pool.query(
        "insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en) values ($1, $2, $3, 'contacted', 'تم التواصل', 'Contacted')",
        [`${owner}-stage`, owner, `${owner}-s`],
      );
      await pool.query(
        `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, current_stage_code, website_status, phone)
         values ($1, $2, 'فندق', $3, $4, 'contacted', 'none', ' ')`,
        [`${owner}-c`, owner, `${owner}-s`, `${owner}-eg`],
      );
    }
    await pool.query(
      `insert into crm.contacts (id, workspace_id, company_id, full_name, phone, is_primary, is_deleted)
       values ($1, $4, $5, 'سكرتارية', '1', false, false), ($2, $4, $5, 'المدير', '2', true, false), ($3, $4, $5, 'قديم', '3', true, true)`,
      [`${ws}-p1`, `${ws}-p2`, `${ws}-p3`, ws, `${ws}-c`],
    );
    for (const [id, status] of [['o1', 'open'], ['o2', 'open'], ['o3', 'won']]) {
      await pool.query(
        "insert into crm.opportunities (id, workspace_id, company_id, sector_id, title, stage_code, status) values ($1, $2, $3, $4, 'صفقة', 'contacted', $5)",
        [`${ws}-${id}`, ws, `${ws}-c`, `${ws}-s`, status],
      );
    }
  });

  it('answers what the reader needs, in both languages, with the main contact standing in for a missing phone', async () => {
    const answer = await api.companyCard(user, { companyId: `${ws}-c` });
    expect(answer.status).toBe(200);
    expect((answer.body as { company: unknown }).company).toMatchObject({
      name: 'فندق',
      marketEn: 'Hotels',
      placeAr: 'مصر',
      stageAr: 'تم التواصل',
      stageEn: 'Contacted',
      websiteStatus: 'none',
      contactName: 'المدير',
      phone: '2',
      openDeals: 2,
    });
  });

  it('says nothing about another workspace, an archived client or no client at all', async () => {
    expect((await api.companyCard(user, { companyId: `${other}-c` })).status).toBe(404);
    expect((await api.companyCard(user, {})).status).toBe(400);
    await pool.query('update crm.companies set is_deleted = true where id = $1', [`${ws}-c`]);
    expect((await api.companyCard(user, { companyId: `${ws}-c` })).status).toBe(404);
  });
});
