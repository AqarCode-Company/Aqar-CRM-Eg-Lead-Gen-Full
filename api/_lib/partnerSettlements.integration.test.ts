import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('partner settlements and collection lifecycle (PostgreSQL)', () => {
  const ws = `settle-${randomUUID()}`, other = `settle-${randomUUID()}`;
  const user = { uid: ws, emailVerified: true }, stranger = { uid: other, emailVerified: true };
  const partner = randomUUID(), proposal = randomUUID();
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)',
      [ws, ws + '@example.invalid', other, other + '@example.invalid']);
    await pool.query("insert into crm.commercial_partners (workspace_id,id,name,commission_bps) values ($1,$2,'Partner',1000)", [ws, partner]);
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
       discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [proposal, ws]);
    await pool.query(`insert into crm.proposal_partner_attributions
      (workspace_id,proposal_id,partner_id,partner_name,commission_bps,attributed_at) values ($1,$2,$3,'Partner',1000,now())`, [ws, proposal, partner]);
  });
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.partner_settlements where workspace_id = any($1::text[])', [[ws, other]]);
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
      await pool.query('delete from crm.commercial_partners where workspace_id = any($1::text[])', [[ws, other]]);
      await (await import('./db')).closeDbPool();
    }
  });
  const write = (entry: Record<string, unknown>) => commercial.commercialProposalSave(user, { settlementEntry: { partnerId: partner, ...entry } });
  const collect = (kind: string, amount: string, reference: string) => commercial.commercialProposalSave(user, {
    collectionEntry: { proposalId: proposal, kind, amount, reference },
  });
  const ledger = async () => (await commercial.commercialProposalsPage(user, { settlementsOnly: true })).body;
  it('reserves once, rechecks refunds before payment and retains a paid statement', async () => {
    expect((await write({ operation: 'request', amount: '1', requestReference: 'early' })).status).toBe(409);
    expect((await collect('collection', '1000', 'collection')).status).toBe(200);
    const cancelled = await write({ operation: 'request', amount: '20', requestReference: 'cancelled' });
    const cancelledId = (cancelled.body as { settlement: { id: string } }).settlement.id;
    expect((await write({ operation: 'reject', id: cancelledId })).status).toBe(200);
    const requests = await Promise.all(['one','two'].map((requestReference) => write({ operation: 'request', amount: '70', requestReference })));
    expect(requests.map((r) => r.status).sort()).toEqual([200, 409]);
    const id = (requests.find((r) => r.status === 200)!.body as { settlement: { id: string; requestReference: string } }).settlement.id;
    const ref = (requests.find((r) => r.status === 200)!.body as { settlement: { requestReference: string } }).settlement.requestReference;
    expect((await write({ operation: 'request', amount: '70', requestReference: ref })).status).toBe(200);
    expect((await collect('refund', '400', 'refund')).status).toBe(200);
    expect(await ledger()).toMatchObject({ balances: [{ earnedPiasters: 6000, reservedPiasters: 7000, availablePiasters: -1000 }] });
    expect((await write({ operation: 'approve', id })).status).toBe(409);
    expect((await write({ operation: 'pay', id, paymentReference: 'bank' })).status).toBe(409);
    expect((await collect('collection', '100', 'recovery')).status).toBe(200);
    expect((await write({ operation: 'approve', id })).status).toBe(200);
    expect((await write({ operation: 'pay', id, paymentReference: 'bank' })).status).toBe(200);
    expect((await write({ operation: 'pay', id, paymentReference: 'bank' })).status).toBe(200);
    expect((await write({ operation: 'reject', id })).status).toBe(409);
    expect(await ledger()).toMatchObject({ balances: [{ earnedPiasters: 7000, reservedPiasters: 0, paidPiasters: 7000, availablePiasters: 0 }],
      settlements: expect.arrayContaining([expect.objectContaining({ id, partnerName: 'Partner', status: 'paid', paymentReference: 'bank' })]) });
    expect((await commercial.commercialProposalSave(stranger, { settlementEntry: { partnerId: partner, operation: 'approve', id } })).status).toBe(404);
    expect((await commercial.commercialProposalsPage(stranger, { settlementsOnly: true })).body).toEqual({ balances: [], settlements: [] });
    expect((await collect('refund', '100', 'late-refund')).status).toBe(200);
    expect(await ledger()).toMatchObject({ balances: [{ availablePiasters: -1000 }] });
  });
  it('refuses writes from a read-only demo workspace', async () => {
    await pool.query('update crm.workspaces set is_demo = true where id = $1', [ws]);
    try {
      expect((await write({ operation: 'request', amount: '1', requestReference: 'demo' })).status).toBe(403);
    } finally { await pool.query('update crm.workspaces set is_demo = false where id = $1', [ws]); }
  });
});
