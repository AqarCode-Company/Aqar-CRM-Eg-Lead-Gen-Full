import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

type Body = Record<string, never> & { [key: string]: unknown };

/** A client's link against the real schema, through the same dispatcher the two adapters call. */
integration('the client link of an issued proposal, and templates (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `link-ws-${run}`;
  const other = `link-other-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const stranger = { uid: other, email: `${other}@example.invalid`, emailVerified: true };
  let db: typeof import('./db');
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let proposals: typeof import('./commercialProposals');
  let price = 0;

  /** No headers at all: what a client's browser sends. */
  const open = (token: string) => db.handleDbAction('proposal-link-open', { token }, {});
  const decide = (token: string, body: object) => db.handleDbAction('proposal-link-decide', { token, ...body }, {});
  const act = (action: string, payload: object, as = user) => proposals.handleCommercialProposalAction(as, action, payload);
  const issued = async () => {
    const saved = await act('commercial-proposal-save', {
      clientName: 'شركة النور', tierId: 'start', addonIds: [],
      quote: {
        currency: 'EGP', lines: [{ id: 'tier:start', label: 'موقع بداية', amount: price, kind: 'tier' }], subtotal: price,
        discount: { kind: 'amount', value: 100, amount: 100, reason: 'سبب داخلي', actor: 'اسم داخلي' }, total: price - 100, validityDays: 14, notes: [],
      },
    });
    const { id } = (saved.body as { proposal: { id: string } }).proposal;
    await act('commercial-proposal-save', { id, internalApproval: true });
    expect((await act('commercial-proposal-issue', { id })).status).toBe(200);
    return id;
  };
  const link = async (id: string) => ((await act('commercial-proposal-link-create', { id })).body as { token: string }).token;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    db = await import('./db');
    pool = db.getDbPool();
    proposals = await import('./commercialProposals');
    for (const each of [user, stranger]) {
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [each.uid, each.email]);
    }
    price = Number((await pool.query("select price_egp from crm.website_pricing_plans where id = 'start'")).rows[0].price_egp);
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
  });

  it('shows the client the document and nothing of the workspace, and stores no usable secret', async () => {
    const token = await link(await issued());
    const answer = await open(token);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ proposal: { clientName: 'شركة النور', status: 'issued', quote: { total: price - 100 } } });
    const sent = JSON.stringify(answer.body);
    for (const secret of ['سبب داخلي', 'اسم داخلي', ws, user.email]) expect(sent).not.toContain(secret);
    const stored = await pool.query('select l.*, l.first_opened_at is not null as opened from crm.commercial_proposal_links l where workspace_id = $1', [ws]);
    expect(JSON.stringify(stored.rows)).not.toContain(token);
    expect(stored.rows[0].opened).toBe(true);
  });

  it('lets the client decide once, records the name and the audit row, and shows it to the owner', async () => {
    const id = await issued();
    const token = await link(id);
    expect(await decide(token, { decision: 'accepted' })).toMatchObject({ status: 400, body: { code: 'name_required' } });
    expect(await decide(token, { decision: 'declined', name: 'منى' })).toMatchObject({ status: 400, body: { code: 'reason_required' } });
    const answers = await Promise.all([
      decide(token, { decision: 'accepted', name: 'منى' }),
      decide(token, { decision: 'declined', name: 'سامي', reason: 'السعر' }),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const { proposal } = (await act('commercial-proposal-get', { id })).body as { proposal: Body };
    expect(['منى', 'سامي']).toContain(proposal.decidedByClientName);
    const audit = await pool.query(
      "select actor_type from crm.audit_logs where workspace_id = $1 and entity_id = $2 and action in ('commercial_proposal_accepted', 'commercial_proposal_declined')", [ws, id]);
    expect(audit.rows).toEqual([{ actor_type: 'system' }]);
    expect(await open(token)).toMatchObject({ status: 200, body: { proposal: { status: proposal.status } } });
  });

  it('gives one answer for a link that is unknown, malformed, replaced, revoked, expired or superseded', async () => {
    const closed = { status: 404, body: { code: 'link_unavailable' } };
    const id = await issued();
    const first = await link(id);
    const second = await link(id);
    expect(await open(first)).toMatchObject(closed);
    expect((await open(second)).status).toBe(200);
    expect((await act('commercial-proposal-link-revoke', { id })).status).toBe(200);
    expect(await open(second)).toMatchObject(closed);
    expect(await decide(second, { decision: 'accepted', name: 'منى' })).toMatchObject(closed);
    expect(await open('A'.repeat(43))).toMatchObject(closed);
    expect(await open("' or 1=1")).toMatchObject(closed);

    const third = await link(id);
    await pool.query("update crm.commercial_proposal_links set created_at = now() - interval '2 days', expires_at = now() - interval '1 second' where workspace_id = $1 and proposal_id = $2 and revoked_at is null", [ws, id]);
    expect(await open(third)).toMatchObject(closed);

    const fourth = await link(id);
    const revision = ((await act('commercial-proposal-revise', { id })).body as { proposal: { id: string } }).proposal.id;
    await act('commercial-proposal-save', { id: revision, internalApproval: true });
    await act('commercial-proposal-issue', { id: revision });
    expect(await open(fourth)).toMatchObject(closed);
  });

  it('ends with the last day of the validity in the workspace calendar, and is refused past it', async () => {
    const id = await issued();
    await pool.query("update crm.commercial_proposals set issued_at = '2099-01-01T23:30:00Z' where id = $1", [id]);
    // 23:30 UTC is already 2 January in Cairo; 14 days later the price is good through the 16th.
    expect((await act('commercial-proposal-link-create', { id })).body).toMatchObject({ link: { expiresAt: '2099-01-16T22:00:00.000Z' } });
    await pool.query("update crm.commercial_proposals set issued_at = now() - interval '40 days' where id = $1", [id]);
    expect(await act('commercial-proposal-link-create', { id })).toMatchObject({ status: 409, body: { code: 'proposal_expired' } });
  });

  it('is only for the workspace that owns an issued proposal', async () => {
    const id = await issued();
    expect((await act('commercial-proposal-link-create', { id }, stranger)).status).toBe(404);
    await link(id);
    expect((await act('commercial-proposal-link-revoke', { id }, stranger)).status).toBe(404);
    await act('commercial-proposal-decide', { id, decision: 'accepted' });
    expect(await act('commercial-proposal-link-create', { id })).toMatchObject({ status: 409, body: { code: 'not_issued' } });
  });

  it('keeps templates by name, inside the workspace, and refuses an item that is not sold', async () => {
    const save = (payload: object, as = user) => act('commercial-template-save', payload, as);
    const first = await save({ name: 'فندق صغير', tierId: 'start', addonIds: [], extraPages: 2, language: 'ar' });
    const { template } = first.body as { template: { id: string } };
    expect((await save({ name: ' فندق صغير ', tierId: 'start', extraPages: 5 })).body).toMatchObject({ template: { id: template.id, extraPages: 5 } });
    expect(await save({ name: 'x', tierId: 'nope' })).toMatchObject({ status: 400, body: { code: 'bad_tier' } });
    expect(await save({ name: 'x', tierId: 'start', addonIds: ['addon:nope'] })).toMatchObject({ status: 400, body: { code: 'bad_addon' } });
    expect((await act('commercial-templates', {}, stranger)).body).toEqual({ templates: [] });
    expect((await act('commercial-template-delete', { id: template.id }, stranger)).status).toBe(404);
    expect((await act('commercial-template-delete', { id: template.id })).status).toBe(200);
    expect((await act('commercial-templates', {})).body).toEqual({ templates: [] });
  });
});
