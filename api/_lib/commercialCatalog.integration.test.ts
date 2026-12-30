import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('native commercial catalog and proposal lifecycle (PostgreSQL)', () => {
  const uid = `catalog-${randomUUID()}`;
  const user = { uid, email: `${uid}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let proposals: typeof import('./commercialProposals');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    proposals = await import('./commercialProposals');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)', [uid, user.email]);
  });
  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = $1', [uid]);
    await (await import('./db')).closeDbPool();
  });

  it('prices actual catalog entries, persists their links and requires approval before issue', async () => {
    const create = async (kind: string, nameAr: string, nameEn: string, priceEgp: number, unit: string) => {
      const result = await proposals.commercialProposalSave(user, { catalogEntry: { kind, nameAr, nameEn, priceEgp, unit } });
      expect(result.status).toBe(200);
      return (result.body as { catalogEntry: { id: string } }).catalogEntry.id;
    };
    const setup = await create('service', 'إعداد الفندق', 'Hotel setup', 12000, 'per_project');
    const support = await create('package', 'دعم شهري', 'Monthly support', 1500, 'per_month');
    const quote = { currency: 'EGP', lines: [
      { id: `catalog:${setup}`, label: 'Hotel setup', amount: 12000, kind: 'tier', unit: 'per_project' },
      { id: `catalog:${support}`, label: 'Monthly support', amount: 1500, kind: 'catalog', unit: 'per_month' },
    ], subtotal: 12000, total: 12000, discount: null, monthlyTotal: 1500, validityDays: 14, notes: [] };
    const draft = { clientName: 'Hotel client', language: 'en', tierId: `catalog:${setup}`,
      catalogEntryIds: [setup, support], addonIds: [], extraPages: 0, quote };
    const wrong = { ...quote, lines: [quote.lines[0], { ...quote.lines[1], unit: 'per_project' }] };
    expect(await proposals.commercialProposalSave(user, { ...draft, quote: wrong })).toMatchObject({ status: 400 });
    const saved = await proposals.commercialProposalSave(user, draft);
    expect(saved.status).toBe(200);
    const id = (saved.body as { proposal: { id: string } }).proposal.id;
    const links = await pool.query('select catalog_entry_id from crm.commercial_proposal_catalog_lines where workspace_id = $1 and proposal_id = $2 order by position', [uid, id]);
    expect(links.rows.map(row => row.catalog_entry_id)).toEqual([setup, support]);
    expect(await proposals.commercialProposalIssue(user, { id })).toMatchObject({ status: 409, body: { code: 'approval_required' } });
    expect((await proposals.commercialProposalSave(user, { id, internalApproval: true })).status).toBe(200);
    expect((await proposals.commercialProposalIssue(user, { id })).status).toBe(200);
    const revision = await proposals.commercialProposalRevise(user, { id });
    expect(revision.status).toBe(200);
    const revisionId = (revision.body as { proposal: { id: string } }).proposal.id;
    const copied = await pool.query('select catalog_entry_id from crm.commercial_proposal_catalog_lines where workspace_id = $1 and proposal_id = $2 order by position', [uid, revisionId]);
    expect(copied.rows.map(row => row.catalog_entry_id)).toEqual([setup, support]);
  });
});
