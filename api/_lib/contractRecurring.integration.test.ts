import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('agreed recurring services (PostgreSQL)', () => {
  const ws = `recurring-${randomUUID()}`, other = `recurring-${randomUUID()}`, proposal = randomUUID(), yearly = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)', [ws,ws+'@example.invalid',other,other+'@example.invalid']);
    for (const id of [proposal, yearly]) {
      await pool.query(`insert into crm.commercial_proposals
        (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
        discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
        values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [id,ws]);
      expect((await commercial.commercialProposalSave({ uid: ws, emailVerified: true }, { contractEntry: {
        proposalId: id, operation: 'create', scope: 'Scope', terms: 'Terms', reference: 'agreement',
      } })).status).toBe(200);
    }
  });
  afterAll(async () => {
    if (pool) { await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws,other]]); await (await import('./db')).closeDbPool(); }
  });
  it('records immutable terms, calculates run rate, and isolates workspaces', async () => {
    const save = (extra: Record<string, unknown>, uid = ws) => commercial.commercialProposalSave({ uid, emailVerified: true },
      { recurringEntry: { proposalId: proposal, version: 1, cadence: 'monthly', amount: '120.50', startsOn: '2000-01-01',
        endsOn: null, description: 'Maintenance', reference: 'accepted', ...extra } });
    const report = (uid: string) => commercial.commercialProposalsPage({ uid, emailVerified: true }, { recurringOnly: true });
    expect((await save({}, other)).status).toBe(404);
    expect((await save({ startsOn: '2026-02-30' })).status).toBe(400);
    expect((await save({ endsOn: '2000-01-01' })).status).toBe(400);
    expect((await save({ amount: '0' })).status).toBe(400);
    expect((await save({ version: 2 })).status).toBe(409);
    expect((await save({})).status).toBe(200);
    expect((await save({ amount: '1' })).status).toBe(409);
    expect((await save({ proposalId: yearly, cadence: 'yearly', amount: '1200' })).status).toBe(200);
    const rows = (await report(ws)).body as { recurring: Array<{ monthlyPiasters: number }> };
    expect(rows.recurring.map(r => r.monthlyPiasters).sort((a,b) => a-b)).toEqual([10000,12050]);
    expect((await report(other)).body).toEqual({ recurring: [] });
    const read = await commercial.commercialProposalGet({ uid: ws, emailVerified: true }, { id: proposal });
    expect(read.body).toMatchObject({ proposal: { recurring: { version: 1, amountPiasters: 12050 } } });
    expect((await commercial.commercialProposalGet({ uid: other, emailVerified: true }, { id: proposal })).status).toBe(404);
    await pool.query("update crm.contract_recurring_terms set ends_on = '2001-01-01' where workspace_id = $1 and cadence = 'yearly'", [ws]);
    expect(((await report(ws)).body as { recurring: unknown[] }).recurring).toHaveLength(1);
  });
});
