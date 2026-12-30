import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allocateInstallmentEntry, allocateInstallments } from '../../packages/contracts/src/proposal-installments.js';
import { parseInstallments } from './proposalInstallments.js';

it('rejects invalid dates, ordering and amounts and allocates refunds oldest-first', () => {
  expect(parseInstallments([{ dueDate: '2026-02-30', amount: '1' }, { dueDate: '2026-03-01', amount: '2' }])).toBeNull();
  expect(parseInstallments([{ dueDate: '2026-03-01', amount: '0' }, { dueDate: '2026-02-01', amount: '2' }])).toBeNull();
  const terms = [{ position: 1, dueDate: '2026-01-01', amountPiasters: 6000 }, { position: 2, dueDate: '2026-02-01', amountPiasters: 4000 }];
  expect(allocateInstallments(terms, 7500).map((t) => t.outstandingPiasters)).toEqual([0, 2500]);
  expect(allocateInstallments(terms, 5000).map((t) => t.outstandingPiasters)).toEqual([1000, 4000]);
  const balances = allocateInstallments(terms, 5000);
  expect(allocateInstallmentEntry(balances, 'collection', 4000, 2)).toEqual([{ position: 2, amountPiasters: 4000 }]);
  expect(allocateInstallmentEntry(balances, 'refund', 1, 2)).toBeNull();
  expect(allocateInstallmentEntry(balances, 'refund', 3000, null)).toEqual([{ position: 1, amountPiasters: 3000 }]);
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('proposal installments (PostgreSQL)', () => {
  const ws = `terms-${randomUUID()}`, other = `terms-${randomUUID()}`, id = randomUUID();
  const user = { uid: ws, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let commercial: typeof import('./commercialProposals');
  const terms = [{ dueDate: '2026-01-01', amount: '600' }, { dueDate: '2026-02-01', amount: '400' }];
  const save = () => commercial.commercialProposalSave(user, { installmentEntry: { proposalId: id, terms } });
  const collect = (kind: string, amount: string, reference: string) => commercial.commercialProposalSave(user, { collectionEntry: { proposalId: id, kind, amount, reference } });
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    pool = (await import('./db')).getDbPool();
    commercial = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id,owner_id,owner_email) values ($1,$1,$2),($3,$3,$4)', [ws, ws+'@example.invalid', other, other+'@example.invalid']);
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
       discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [id, ws]);
  });
  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
      await (await import('./db')).closeDbPool();
    }
  });
  it('locks agreed terms, enforces ownership and reopens terms after a refund', async () => {
    expect((await commercial.commercialProposalSave({ uid: other, emailVerified: true }, { installmentEntry: { proposalId: id, terms } })).status).toBe(404);
    expect((await commercial.commercialProposalSave(user, { installmentEntry: { proposalId: id, terms: [terms[0], { ...terms[1], amount: '399' }] } })).status).toBe(409);
    expect((await save()).status).toBe(200);
    expect((await save()).status).toBe(200);
    expect((await collect('collection', '750', 'collection')).status).toBe(200);
    expect((await collect('refund', '250', 'refund')).status).toBe(200);
    const read = await commercial.commercialProposalGet(user, { id });
    const result = (read.body as { proposal: { installments: Array<{ outstandingPiasters: number }> } }).proposal;
    expect(result.installments.map((t) => t.outstandingPiasters)).toEqual([10000, 40000]);
    expect((await commercial.commercialProposalSave(user, { installmentEntry: { proposalId: id, terms: [{ ...terms[0], amount: '500' }, { ...terms[1], amount: '500' }] } })).status).toBe(409);
    await pool.query('update crm.workspaces set is_demo = true where id = $1', [ws]);
    try { expect((await save()).status).toBe(403); }
    finally { await pool.query('update crm.workspaces set is_demo = false where id = $1', [ws]); }
  });
  it('preserves targeted allocations, legacy opening balances, retries and concurrent limits', async () => {
    const second = randomUUID();
    await pool.query(`insert into crm.commercial_proposals
      (id,workspace_id,client_name,tier_id,addon_ids,extra_pages,currency,language,discount_kind,subtotal_egp,
       discount_egp,total_egp,validity_days,quote,created_by,status,reference,issued_at,decided_at)
      values ($1,$2,'Client','start','{}',0,'EGP','en','none',1000,0,1000,14,'{}',$2,'accepted',$1,now(),now())`, [second, ws]);
    const write = (kind: string, amount: string, reference: string, installmentPosition?: number) =>
      commercial.commercialProposalSave(user, { collectionEntry: { proposalId: second, kind, amount, reference: `second-${reference}`, installmentPosition } });
    // Seed a previous-release entry and schedule without allocation rows.
    await pool.query(`insert into crm.proposal_collection_entries (workspace_id,id,proposal_id,kind,amount_piasters,reference,recorded_by)
      values ($1,$2,$3,'collection',20000,'legacy',$1)`, [ws, randomUUID(), second]);
    await pool.query(`insert into crm.proposal_installments (workspace_id,proposal_id,position,due_date,amount_piasters,created_by)
      values ($1,$2,1,'2026-01-01',60000,$1),($1,$2,2,'2026-02-01',40000,$1)`, [ws, second]);
    await expect(pool.query(`insert into crm.proposal_collection_entries (workspace_id,id,proposal_id,kind,amount_piasters,reference,recorded_by)
      values ($1,$2,$3,'collection',100,'old-writer',$1)`, [ws, randomUUID(), second])).rejects.toMatchObject({ code: '23514' });
    expect((await write('collection', '300', 'target', 2)).status).toBe(200);
    expect((await write('collection', '300', 'target', 2)).status).toBe(200);
    expect((await write('collection', '300', 'target', 1)).status).toBe(409);
    expect((await write('refund', '301', 'too-much', 2)).status).toBe(409);
    expect((await write('collection', '300', 'auto')).status).toBe(200);
    expect((await write('refund', '100', 'refund', 2)).status).toBe(200);
    const race = await Promise.all(['race-a','race-b'].map((ref) => write('collection', '200', ref, 2)));
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    const read = await commercial.commercialProposalGet(user, { id: second });
    const data = (read.body as { proposal: { installments: Array<{ allocatedPiasters: number }>; collectionEntries: Array<{ reference: string; allocations: unknown[] }> } }).proposal;
    expect(data.installments.map((t) => t.allocatedPiasters)).toEqual([50000, 40000]);
    expect(data.collectionEntries.find((e) => e.reference === 'second-target')?.allocations).toEqual([{ position: 2, amountPiasters: 30000 }]);
    expect(data.collectionEntries.find((e) => e.reference === 'legacy')?.allocations).toEqual([]);
    expect((await commercial.commercialProposalGet({ uid: other, emailVerified: true }, { id: second })).status).toBe(404);
  });
});
