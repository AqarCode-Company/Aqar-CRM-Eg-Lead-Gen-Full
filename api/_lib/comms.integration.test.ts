import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The communication layer against a real database, in a throwaway workspace: ingestion is
 * idempotent per sender id, the queue is claimed atomically, and a complaint suppresses the
 * address and pauses the campaign.
 */
integration('the communication layer', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `commstest-${run}`;
  const company = `${ws}-co`;
  const foreignWs = `${ws}-foreign`;
  const foreignCompany = `${foreignWs}-co`;
  const foreignContact = `${foreignWs}-contact`;
  const otherLocalCompany = `${ws}-other-co`;
  const otherLocalContact = `${ws}-other-contact`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let mod: typeof import('./comms');
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let campaignId = '';

  const record = (overrides: Record<string, unknown> = {}) => ({
    externalId: `msg-${Math.random().toString(36).slice(2)}`,
    channel: 'email',
    direction: 'in',
    occurredAt: '2026-12-17T09:30:00.000Z',
    companyId: company,
    subject: 'استفسار',
    body: 'هل لديكم غرف متاحة؟',
    ...overrides,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    mod = await import('./comms');
    pool = db.getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)', [ws, `${ws}@example.invalid`, foreignWs, `${foreignWs}@example.invalid`]);
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id)
       values ($1,$2,'فندق الاختبار','t','t'),($3,$4,'Foreign hotel','t','t'),($5,$2,'Other local hotel','t','t')`,
      [company, ws, foreignCompany, foreignWs, otherLocalCompany],
    );
    await pool.query(
      `insert into crm.contacts (id, workspace_id, company_id, full_name)
       values ($1,$2,$3,'Foreign contact'),($4,$5,$6,'Other local contact')`,
      [foreignContact, foreignWs, foreignCompany, otherLocalContact, ws, otherLocalCompany],
    );
    campaignId = randomUUID();
    await pool.query(
      `insert into crm.campaigns (id, workspace_id, name, status) values ($1,$2,'حملة الاختبار','running')`,
      [campaignId, ws],
    );
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1)', [[ws, foreignWs]]);
    await pool.end();
  });

  it('stores a message once, and answers a retry as a duplicate', async () => {
    const one = record({ externalId: 'msg-fixed-1' });
    const first = await mod.ingestComms(user, { records: [one] });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ stored: 1, duplicates: 0, rejected: 0 });
    const again = await mod.ingestComms(user, { records: [one] });
    expect(again.body).toMatchObject({ stored: 0, duplicates: 1, rejected: 0 });
    const count = await pool.query('select count(*)::int as n from crm.comms_events where workspace_id = $1', [ws]);
    expect(count.rows[0].n).toBe(1);
  });

  it('answers each record on its own, so one bad row does not sink the batch', async () => {
    const result = await mod.ingestComms(user, {
      records: [record({ externalId: 'msg-ok-2' }), record({ externalId: 'msg-bad-2', body: '' }), { channel: 'email' }],
    });
    expect(result.body).toMatchObject({ stored: 1, rejected: 2 });
    const results = (result.body as { results: Array<{ status: string; code?: string }> }).results;
    expect(results.map((entry) => entry.status)).toEqual(['stored', 'rejected', 'rejected']);
  });

  it('refuses a link to a company in another workspace', async () => {
    const result = await mod.ingestComms(user, { records: [record({ companyId: 'not-mine' })] });
    const results = (result.body as { results: Array<{ code?: string }> }).results;
    expect(results[0]).toMatchObject({ status: 'rejected', code: 'unknown_company' });
  });

  it('refuses manual and agent timeline links to a contact in another workspace', async () => {
    const manual = await mod.logComms(user, record({ companyId: null, contactId: foreignContact }));
    expect(manual.status).toBe(404);
    expect(manual.body).toMatchObject({ code: 'unknown_contact' });

    const ingested = await mod.ingestComms(user, {
      records: [record({ externalId: 'foreign-contact-message', companyId: null, contactId: foreignContact })],
    });
    expect(ingested.body).toMatchObject({ stored: 0, rejected: 1 });
    expect((ingested.body as { results: Array<{ code?: string }> }).results[0].code).toBe('unknown_contact');

    const rows = await pool.query(
      'select count(*)::int count from crm.comms_events where workspace_id = $1 and contact_id = $2',
      [ws, foreignContact],
    );
    expect(rows.rows[0].count).toBe(0);
  });

  it('rejects a contact paired with a different company in the same workspace', async () => {
    const manual = await mod.logComms(user, record({ companyId: company, contactId: otherLocalContact }));
    expect(manual.status).toBe(409);
    expect(manual.body).toMatchObject({ code: 'contact_company_mismatch' });

    const ingested = await mod.ingestComms(user, {
      records: [record({ externalId: 'mismatched-contact-company', companyId: company, contactId: otherLocalContact })],
    });
    expect((ingested.body as { results: Array<{ code?: string }> }).results[0]).toMatchObject({
      status: 'rejected',
      code: 'contact_company_mismatch',
    });
  });

  it('does not expose a legacy foreign contact link on the workspace timeline', async () => {
    const legacyId = randomUUID();
    await pool.query(
      `insert into crm.comms_events
         (id, workspace_id, channel, direction, kind, occurred_at, company_id, contact_id, body, source)
       values ($1,$2,'email','in','message','2026-12-17T09:30:00Z',$3,$4,'Legacy timeline event','import')`,
      [legacyId, ws, company, foreignContact],
    );

    const byCompany = await mod.readCommsTimeline(user, { companyId: company });
    const event = (byCompany.body as { events: Array<{ id: string; contact_id: string | null }> }).events.find((item) => item.id === legacyId);
    expect(event).toMatchObject({ id: legacyId, contact_id: null });

    const byForeignContact = await mod.readCommsTimeline(user, { contactId: foreignContact });
    expect((byForeignContact.body as { events: unknown[] }).events).toHaveLength(0);
  });

  it('rejects results for unclaimed messages and makes claimed results idempotent', async () => {
    const id = `${ws}-outbox-state`;
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, body)
       values ($1,$2,$3,'email','state@example.invalid','State machine fixture')`,
      [id, ws, campaignId],
    );

    const premature = await mod.recordCommsResults(user, { results: [{ id, status: 'sent' }] });
    expect((premature.body as { results: Array<{ status: string; code?: string }> }).results[0]).toMatchObject({
      status: 'rejected',
      code: 'not_claimed',
    });
    const beforeClaim = await pool.query('select status from crm.comms_outbox where id = $1', [id]);
    expect(beforeClaim.rows[0].status).toBe('queued');

    const claim = await mod.pullCommsQueue(user, { limit: 10 });
    expect((claim.body as { items: Array<{ id: string }> }).items.some((item) => item.id === id)).toBe(true);
    const sent = await mod.recordCommsResults(user, { results: [{ id, status: 'sent' }] });
    expect((sent.body as { results: Array<{ status: string }> }).results[0].status).toBe('sent');

    const repeated = await mod.recordCommsResults(user, { results: [{ id, status: 'sent' }] });
    expect((repeated.body as { results: Array<{ status: string }> }).results[0].status).toBe('duplicate');
    const contradictory = await mod.recordCommsResults(user, { results: [{ id, status: 'failed' }] });
    expect((contradictory.body as { results: Array<{ status: string; code?: string }> }).results[0]).toMatchObject({
      status: 'rejected',
      code: 'invalid_transition',
    });

    const final = await pool.query('select status from crm.comms_outbox where id = $1', [id]);
    expect(final.rows[0].status).toBe('sent');
    const events = await pool.query(
      'select count(*)::int count from crm.comms_events where workspace_id = $1 and external_id = $2',
      [ws, `outbox:${id}`],
    );
    expect(events.rows[0].count).toBe(1);
  });

  it('claims a queued message once, so two agents never send it twice', async () => {
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, subject, body)
       values ($1, $2, $3, 'email', 'info@arayikresort.com', 'مرحبا', 'نص الرسالة')`,
      [`${ws}-out-1`, ws, campaignId],
    );
    const first = await mod.pullCommsQueue(user, { limit: 10 });
    const firstItems = (first.body as { items: Array<{ id: string }> }).items;
    expect(firstItems.map((item) => item.id)).toContain(`${ws}-out-1`);
    const second = await mod.pullCommsQueue(user, { limit: 10 });
    const secondItems = (second.body as { items: Array<{ id: string }> }).items;
    expect(secondItems.map((item) => item.id)).not.toContain(`${ws}-out-1`);
  });

  /** The rows one pull handed out, with the attempt count each one carries. */
  const pulled = (result: { body: unknown }) =>
    (result.body as { items: Array<{ id: string; attempts: number }> }).items;

  /** Move a claim back in time, the way a worker that died leaves it. */
  const backdateClaim = (id: string, minutes: number) =>
    pool.query(
      `update crm.comms_outbox set claimed_at = now() - make_interval(mins => $2::int) where id = $1`,
      [id, minutes],
    );

  it('reclaims a claim whose worker died, once the claim is older than the reclaim age', async () => {
    const id = `${ws}-reclaim-1`;
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, body)
       values ($1,$2,$3,'email','reclaim@example.invalid','نص الرسالة')`,
      [id, ws, campaignId],
    );

    const first = await mod.pullCommsQueue(user, { limit: 50 });
    expect(pulled(first)).toContainEqual(expect.objectContaining({ id, attempts: 1 }));

    // The worker that claimed it never came back and recorded nothing. A fresh claim is not taken
    // from a worker that may still be sending, so this pull leaves it alone.
    const whileFresh = await mod.pullCommsQueue(user, { limit: 50 });
    expect(pulled(whileFresh).map((item) => item.id)).not.toContain(id);

    await backdateClaim(id, mod.RECLAIM_AFTER_MINUTES + 1);

    const reclaimed = await mod.pullCommsQueue(user, { limit: 50 });
    expect(pulled(reclaimed)).toContainEqual(expect.objectContaining({ id, attempts: 2 }));
    const row = await pool.query('select status, attempts from crm.comms_outbox where id = $1', [id]);
    expect(row.rows[0]).toMatchObject({ status: 'claimed', attempts: 2 });
  });

  it('fails a row that has used every attempt instead of reclaiming it for ever', async () => {
    const id = `${ws}-poison-1`;
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, body)
       values ($1,$2,$3,'email','poison@example.invalid','نص الرسالة')`,
      [id, ws, campaignId],
    );

    // Every worker that touches it dies: claim, lose the worker, claim again.
    for (let attempt = 1; attempt <= mod.MAX_CLAIM_ATTEMPTS; attempt += 1) {
      const claimed = await mod.pullCommsQueue(user, { limit: 50 });
      expect(pulled(claimed)).toContainEqual(expect.objectContaining({ id, attempts: attempt }));
      await backdateClaim(id, mod.RECLAIM_AFTER_MINUTES + 1);
    }

    const afterBound = await mod.pullCommsQueue(user, { limit: 50 });
    expect(pulled(afterBound).map((item) => item.id)).not.toContain(id);

    const row = await pool.query('select status, attempts, last_error from crm.comms_outbox where id = $1', [id]);
    expect(row.rows[0]).toMatchObject({ status: 'failed', attempts: mod.MAX_CLAIM_ATTEMPTS });
    expect(row.rows[0].last_error).toContain(String(mod.MAX_CLAIM_ATTEMPTS));
  });

  it('records the outcome on the timeline, and a complaint suppresses the address and pauses the campaign', async () => {
    const sent = await mod.recordCommsResults(user, { results: [{ id: `${ws}-out-1`, status: 'sent' }] });
    expect(sent.status).toBe(200);
    const timeline = await mod.readCommsTimeline(user, { companyId: company });
    expect(timeline.status).toBe(200);

    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, subject, body)
       values ($1, $2, $3, 'email', 'Boss@ArayikResort.com', 'مرحبا', 'نص الرسالة')`,
      [`${ws}-out-2`, ws, campaignId],
    );
    await mod.pullCommsQueue(user, { limit: 10 });
    await mod.recordCommsResults(user, { results: [{ id: `${ws}-out-2`, status: 'complained' }] });
    const suppression = await pool.query('select address, reason from crm.email_suppressions where workspace_id = $1', [ws]);
    expect(suppression.rows).toEqual([{ address: 'boss@arayikresort.com', reason: 'complaint' }]);
    const campaign = await pool.query('select status, pause_reason from crm.campaigns where id = $1', [campaignId]);
    expect(campaign.rows[0]).toMatchObject({ status: 'paused', pause_reason: 'complaint' });
  });

  it('pauses a domain after three soft bounces and pauses the campaign on a hard one', async () => {
    const soft = async (id: string) => {
      await pool.query(
        `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, body)
         values ($1, $2, $3, 'email', 'x@soft.example', 'نص')`,
        [id, ws, campaignId],
      );
      await mod.pullCommsQueue(user, { limit: 10 });
      return mod.recordCommsResults(user, { results: [{ id, status: 'bounced', bounceKind: 'soft' }] });
    };
    await soft(`${ws}-soft-1`);
    await soft(`${ws}-soft-2`);
    await soft(`${ws}-soft-3`);
    const domain = await pool.query('select soft_bounces, paused_at from crm.email_domain_state where workspace_id = $1 and domain = $2', [ws, 'soft.example']);
    expect(domain.rows[0].soft_bounces).toBe(3);
    expect(domain.rows[0].paused_at).not.toBeNull();

    await pool.query('update crm.campaigns set status = $2 where id = $1', [campaignId, 'running']);
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, body)
       values ($1, $2, $3, 'email', 'y@hard.example', 'نص')`,
      [`${ws}-hard-1`, ws, campaignId],
    );
    await mod.pullCommsQueue(user, { limit: 10 });
    await mod.recordCommsResults(user, { results: [{ id: `${ws}-hard-1`, status: 'bounced', bounceKind: 'hard' }] });
    const paused = await pool.query('select status, pause_reason from crm.campaigns where id = $1', [campaignId]);
    expect(paused.rows[0]).toMatchObject({ status: 'paused', pause_reason: 'hard_bounce' });
  });

  it('shows the owner the queue, why a message failed and what is on hold, and moves nothing', async () => {
    await pool.query(
      `insert into crm.comms_outbox (id, workspace_id, campaign_id, channel, address, subject, status, attempts, claimed_at)
       values ($1, $2, $3, 'email', 'wait@example.invalid', 'مستنية', 'queued', 0, null),
              ($4, $2, $3, 'email', 'gone@example.invalid', 'معلقة', 'claimed', 1, now() - interval '2 hours')`,
      [`${ws}-mon-1`, ws, campaignId, `${ws}-mon-2`],
    );
    const seen = (await mod.readCommsMonitor(user, {})).body as Record<string, any>;
    expect(seen.counts.queued).toBe(1);
    expect(seen.oldestQueuedAt).not.toBeNull();
    expect(seen.stalled).toBe(1);
    expect(seen.pausedDomains).toEqual([expect.objectContaining({ domain: 'soft.example', pauseReason: 'soft_bounces' })]);
    expect(seen.suppressedAddresses).toBe(1);

    const failed = (await mod.readCommsMonitor(user, { status: 'failed', limit: 1 })).body as Record<string, any>;
    expect(failed).toMatchObject({ hasMore: true, messages: [{ status: 'failed', campaignName: 'حملة الاختبار' }] });
    expect((await mod.readCommsMonitor(user, { status: 'lost' })).status).toBe(400);

    const stranger = (await mod.readCommsMonitor({ ...user, uid: foreignWs }, {})).body as Record<string, any>;
    expect(stranger).toMatchObject({ messages: [], stalled: 0, pausedDomains: [], suppressedAddresses: 0 });
    const untouched = await pool.query('select status, attempts from crm.comms_outbox where id = $1', [`${ws}-mon-2`]);
    expect(untouched.rows[0]).toEqual({ status: 'claimed', attempts: 1 });
  });
});
