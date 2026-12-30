import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('recurring invoices (PostgreSQL)', () => {
  const ws = `invoice-${randomUUID()}`, other = `invoice-${randomUUID()}`, proposal = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)', [ws,ws+'@example.invalid',other,other+'@example.invalid']);
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
      discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [proposal,ws]);
    const save = (body: unknown) => commercial.commercialProposalSave({ uid: ws, emailVerified: true }, body);
    expect((await save({ contractEntry: { proposalId: proposal, operation: 'create', scope: 'Scope', terms: 'Terms', reference: 'signed' } })).status).toBe(200);
    expect((await save({ recurringEntry: { proposalId: proposal, version: 1, cadence: 'monthly', amount: '100.50',
      startsOn: '2000-01-31', description: 'Support', reference: 'signed' } })).status).toBe(200);
  });
  afterAll(async () => { if (pool) { await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws,other]]); await (await import('./db')).closeDbPool(); } });
  it('issues once, allocates confirmed payments and refunds, and rejects foreign access', async () => {
    const write = (entry: Record<string, unknown>, uid = ws) => commercial.commercialProposalSave({ uid, emailVerified: true },
      { recurringInvoiceEntry: { proposalId: proposal, ...entry } });
    const issue = { operation: 'issue', version: 1, periodIndex: 0 };
    expect((await write(issue, other)).status).toBe(404);
    expect((await write({ ...issue, periodIndex: 2 })).status).toBe(409);
    const result = await write(issue);
    expect(result.status).toBe(200);
    const invoice = (result.body as { invoices: Array<{ id: string; periodStart: string; periodEnd: string; netPiasters: number }> }).invoices[0]!;
    expect(invoice).toMatchObject({ periodStart: '2000-01-31', periodEnd: '2000-02-29', netPiasters: 0 });
    expect((await write(issue)).body).toEqual(result.body);
    const entry = { operation: 'entry', invoiceId: invoice.id, kind: 'collection', amount: '100.50', reference: 'paid' };
    expect((await write(entry)).status).toBe(200);
    expect((await write(entry)).status).toBe(200);
    expect((await write({ ...entry, reference: 'extra', amount: '1' })).status).toBe(409);
    const refund = await write({ ...entry, kind: 'refund', amount: '20', reference: 'refund' });
    expect(refund.body).toMatchObject({ invoices: [{ netPiasters: 8050 }] });
    expect((await write({ ...entry, kind: 'refund', amount: '81', reference: 'excess' })).status).toBe(409);
  });
});
