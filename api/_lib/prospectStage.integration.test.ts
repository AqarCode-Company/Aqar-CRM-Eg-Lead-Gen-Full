import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('prospect stage forecast (PostgreSQL)', () => {
  const ws = `stage-${randomUUID()}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let move: typeof import('./prospects').prospectSetStage;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    move = (await import('./prospects')).prospectSetStage;
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [ws, user.email]);
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [`${ws}-sector`, ws]);
    await pool.query("insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')", [`${ws}-country`, ws]);
    await pool.query("insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, current_stage_code) values ($1, $2, 'شركة', $3, $4, 'contacted')", [`${ws}-company`, ws, `${ws}-sector`, `${ws}-country`]);
    await pool.query("insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, outcome_type) values ($1, $2, $3, 'qualified', 'مؤهلة', 'Qualified', 'open'), ($4, $2, $3, 'deferred', 'مؤجلة', 'Deferred', 'deferred')", [`${ws}-qualified`, ws, `${ws}-sector`, `${ws}-deferred`]);
    await pool.query("insert into crm.opportunities (id, workspace_id, company_id, sector_id, title, stage_code, status, probability) values ($1, $3, $4, $5, 'صفقة', 'contacted', 'open', 20), ($2, $3, $4, $5, 'صفقة مكتملة', 'contacted', 'won', 100)", [`${ws}-open`, `${ws}-won`, ws, `${ws}-company`, `${ws}-sector`]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = $1', [ws]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('updates the forecast and stage together while preserving won deals', async () => {
    expect((await move(user, { companyId: `${ws}-company`, stageCode: 'qualified' })).status).toBe(200);
    const result = await pool.query('select id, stage_code, stage_id, status, probability from crm.opportunities where workspace_id = $1 order by id', [ws]);
    expect(result.rows).toEqual([
      { id: `${ws}-open`, stage_code: 'qualified', stage_id: `${ws}-qualified`, status: 'open', probability: 40 },
      { id: `${ws}-won`, stage_code: 'contacted', stage_id: null, status: 'won', probability: 100 },
    ]);
    expect((await move(user, { companyId: `${ws}-company`, stageCode: 'deferred' })).status).toBe(200);
    const deferred = await pool.query('select status, probability from crm.opportunities where id = $1', [`${ws}-open`]);
    expect(deferred.rows[0]).toEqual({ status: 'deferred', probability: 25 });
  });
});
