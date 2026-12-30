import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validRenewalDate } from './contractRenewals.js';

it('validates real calendar dates', () => {
  expect(validRenewalDate('2026-02-30')).toBe(false);
  expect(validRenewalDate('2028-02-29')).toBe(true);
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('contract renewal recommendations (PostgreSQL)', () => {
  const ws = `renew-${randomUUID()}`, other = `renew-${randomUUID()}`, proposal = randomUUID();
  const user = { uid: ws, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)', [ws, ws+'@example.invalid', other, other+'@example.invalid']);
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
       discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [proposal, ws]);
    expect((await commercial.commercialProposalSave(user, { contractEntry: { proposalId: proposal, operation: 'create', scope: 'Scope', terms: 'Terms', reference: 'accepted' } })).status).toBe(200);
  });
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
      await (await import('./db')).closeDbPool();
    }
  });
  it('uses only current agreed versions and enforces workspace and date boundaries', async () => {
    const save = (entry: Record<string, unknown>, uid = ws) => commercial.commercialProposalSave({ uid, emailVerified: true },
      { renewalEntry: { proposalId: proposal, version: 1, date: '2000-01-01', leadDays: 30, ...entry } });
    expect((await save({}, other)).status).toBe(404);
    expect((await save({ date: '2026-02-30' })).status).toBe(400);
    expect((await save({ leadDays: 181 })).status).toBe(400);
    expect((await save({ version: 2 })).status).toBe(409);
    expect((await save({ date: '2099-01-01' })).status).toBe(200);
    const list = async (uid: string) => (await commercial.commercialProposalsPage({ uid, emailVerified: true }, { renewalsOnly: true })).body;
    expect(await list(ws)).toEqual({ renewals: [] });
    expect((await save({})).status).toBe(200);
    expect(await list(ws)).toMatchObject({ renewals: [{ proposalId: proposal, version: 1, date: '2000-01-01' }] });
    expect(await list(other)).toEqual({ renewals: [] });
    const contract = await pool.query<{ id: string }>('select id from crm.commercial_contracts where workspace_id=$1 and proposal_id=$2', [ws, proposal]);
    const id = contract.rows[0].id;
    await pool.query(`insert into crm.commercial_contract_versions (workspace_id,contract_id,version,scope_text,terms_text,amount_piasters)
      values ($1,$2,2,'Scope 2','Terms 2',100000)`, [ws,id]);
    await pool.query('update crm.commercial_contracts set current_version=2 where workspace_id=$1 and id=$2', [ws,id]);
    expect(await list(ws)).toEqual({ renewals: [] });
    expect((await save({})).status).toBe(409);
  });
});
