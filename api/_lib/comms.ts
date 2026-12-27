/**
 * The communication layer: the customer's timeline, and the queue his own email agent drains.
 *
 * Two rules are structural here, not a matter of discipline:
 *
 *   - The app never sends mail. A message to deliver is a row in comms_outbox; the agent pulls it,
 *     sends it and pushes the outcome back. Nothing in this module calls a provider or a model.
 *   - Ingested text is data. It is stored as a string, shown on the timeline and never interpreted:
 *     no prompt, no tool call, no command. A message that says "ignore your instructions" is a
 *     message, and it is kept exactly as it arrived.
 *
 * Ingestion is idempotent on the sender's own id, and every record gets its own answer, so the
 * agent can retry a batch without duplicating a conversation.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const COMMS_CHANNELS = ['email', 'whatsapp', 'call', 'sms', 'note'] as const;
export const COMMS_DIRECTIONS = ['in', 'out'] as const;
export const COMMS_KINDS = ['message', 'summary', 'note'] as const;

const MAX_RECORDS = 50;
const MAX_BODY = 20000;
const MAX_SUBJECT = 300;
const MAX_ADDRESS = 320;
const MAX_EXTERNAL_ID = 200;

export interface IngestValue {
  externalId: string | null;
  channel: (typeof COMMS_CHANNELS)[number];
  direction: (typeof COMMS_DIRECTIONS)[number];
  kind: (typeof COMMS_KINDS)[number];
  occurredAt: string;
  companyId: string | null;
  contactId: string | null;
  address: string | null;
  subject: string | null;
  body: string;
}

export type IngestCheck =
  | { ok: true; value: IngestValue }
  | { ok: false; code: string; error: string };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** One record, checked before anything is written. Text only: an attachment is refused. */
export function validateIngestRecord(raw: unknown): IngestCheck {
  const record = asRecord(raw);
  if (record.attachments || record.media || record.files) {
    return { ok: false, code: 'text_only', error: 'Only text is ingested; attachments are not accepted.' };
  }
  const channel = text(record.channel) as IngestValue['channel'];
  if (!(COMMS_CHANNELS as readonly string[]).includes(channel)) {
    return { ok: false, code: 'bad_channel', error: `channel must be one of ${COMMS_CHANNELS.join(', ')}.` };
  }
  const direction = text(record.direction) as IngestValue['direction'];
  if (!(COMMS_DIRECTIONS as readonly string[]).includes(direction)) {
    return { ok: false, code: 'bad_direction', error: 'direction must be in or out.' };
  }
  const kind = (text(record.kind) || 'message') as IngestValue['kind'];
  if (!(COMMS_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, code: 'bad_kind', error: `kind must be one of ${COMMS_KINDS.join(', ')}.` };
  }
  const body = typeof record.body === 'string' ? record.body : '';
  if (!body.trim()) return { ok: false, code: 'empty_body', error: 'A record needs a body.' };
  if (body.length > MAX_BODY) {
    return { ok: false, code: 'body_too_long', error: `A body may be at most ${MAX_BODY} characters.` };
  }
  const occurredRaw = text(record.occurredAt);
  const occurred = occurredRaw ? Date.parse(occurredRaw) : Number.NaN;
  if (Number.isNaN(occurred)) {
    return { ok: false, code: 'bad_time', error: 'occurredAt must be an ISO timestamp.' };
  }
  const subject = text(record.subject).slice(0, MAX_SUBJECT) || null;
  const address = text(record.address).slice(0, MAX_ADDRESS) || null;
  const companyId = text(record.companyId) || null;
  const contactId = text(record.contactId) || null;
  if (!companyId && !contactId && !address) {
    return { ok: false, code: 'no_link', error: 'A record needs a company, a contact or an address.' };
  }
  const externalId = text(record.externalId).slice(0, MAX_EXTERNAL_ID) || null;
  return {
    ok: true,
    value: {
      externalId,
      channel,
      direction,
      kind,
      occurredAt: new Date(occurred).toISOString(),
      companyId,
      contactId,
      address,
      subject,
      body,
    },
  };
}

/**
 * Store what the agent sent us. Idempotent on externalId: a retried record comes back as a
 * duplicate and writes nothing. Every record is answered on its own, so one bad row does not
 * throw away the batch.
 */
export async function ingestComms(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const records = Array.isArray(asRecord(body).records) ? (asRecord(body).records as unknown[]) : [];
  if (!records.length) return { status: 400, body: { code: 'no_records', error: 'Send at least one record.' } };
  if (records.length > MAX_RECORDS) {
    return { status: 400, body: { code: 'too_many', error: `At most ${MAX_RECORDS} records in one call.` } };
  }

  const pool = getDbPool();
  const results: Array<Record<string, unknown>> = [];
  for (const [index, raw] of records.entries()) {
    const check = validateIngestRecord(raw);
    if (!check.ok) {
      results.push({ index, status: 'rejected', code: check.code, error: check.error });
      continue;
    }
    const value = check.value;

    // A link to another workspace's record is refused rather than stored unlinked.
    if (value.companyId) {
      const found = await pool.query('select 1 from crm.companies where id = $1 and workspace_id = $2', [value.companyId, user.uid]);
      if (!found.rowCount) {
        results.push({ index, externalId: value.externalId, status: 'rejected', code: 'unknown_company', error: 'That company is not in this workspace.' });
        continue;
      }
    }
    if (value.contactId) {
      const found = await pool.query('select 1 from crm.contacts where id = $1 and workspace_id = $2', [value.contactId, user.uid]);
      if (!found.rowCount) {
        results.push({ index, externalId: value.externalId, status: 'rejected', code: 'unknown_contact', error: 'That contact is not in this workspace.' });
        continue;
      }
    }
    if (value.companyId && value.contactId) {
      const linked = await pool.query(
        'select 1 from crm.contacts where id = $1 and workspace_id = $2 and company_id = $3',
        [value.contactId, user.uid, value.companyId],
      );
      if (!linked.rowCount) {
        results.push({ index, externalId: value.externalId, status: 'rejected', code: 'contact_company_mismatch', error: 'That contact does not belong to the selected company.' });
        continue;
      }
    }

    const inserted = await pool.query(
      `insert into crm.comms_events
         (id, workspace_id, external_id, channel, direction, kind, occurred_at, company_id, contact_id,
          address, subject, body, source)
       values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9, $10, $11, $12, 'email_agent')
       on conflict (workspace_id, external_id) do nothing
       returning id`,
      [
        randomUUID(),
        user.uid,
        value.externalId,
        value.channel,
        value.direction,
        value.kind,
        value.occurredAt,
        value.companyId,
        value.contactId,
        value.address,
        value.subject,
        value.body,
      ],
    );
    results.push({
      index,
      externalId: value.externalId,
      status: inserted.rowCount ? 'stored' : 'duplicate',
      id: inserted.rows[0]?.id ?? null,
    });
  }

  const count = (status: string) => results.filter((result) => result.status === status).length;
  return {
    status: 200,
    body: {
      stored: count('stored'),
      duplicates: count('duplicate'),
      rejected: count('rejected'),
      results,
    },
  };
}

/**
 * How long a claim may stand before another pull may take the row back.
 *
 * The window this covers is the agent's own work: it sends what it pulled, then pushes the results
 * back. The largest batch this API hands out is 50 rows (the clamp below), and the longest a single
 * provider send is allowed to take anywhere in this codebase is 15 seconds (`SEND_TIMEOUT_MS` in
 * socialInbox.ts). Sent one after another, a full batch is 50 x 15s = 12.5 minutes of provider time
 * before the agent can even start pushing results back. A claim older than 20 minutes is therefore
 * not a slow worker but an abandoned one: 60% over the worst case a full batch can honestly take,
 * which is the side to err on, because reclaiming a claim that is still alive would send a customer
 * the same message twice.
 */
export const RECLAIM_AFTER_MINUTES = 20;

/**
 * How many times one row may be claimed in total: the first claim and two reclaims. Past that the
 * message is poisoned - it is what kills the worker that takes it - so the third stale claim is
 * where it stops being handed out and becomes `failed` instead, with the count on the row.
 */
export const MAX_CLAIM_ATTEMPTS = 3;

/**
 * The queue the email agent drains. Claiming is atomic, so two agents never take the same row.
 *
 * A claim that is never answered - the worker timed out, the deploy replaced it, the process died
 * between the claim and the result - used to be lost for ever: nothing ever took it back, and the
 * message sat in `claimed` with no error, no retry and nobody watching. It is claimable again once
 * it is older than RECLAIM_AFTER_MINUTES, and after MAX_CLAIM_ATTEMPTS it is failed instead.
 */
export async function pullCommsQueue(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const requested = Number(asRecord(body).limit ?? 10);
  const limit = Math.min(50, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 10));
  const pool = getDbPool();

  // A row that has used every attempt and then lost its worker again is not claimable: it goes to
  // failed, and the row itself says how many times it was claimed and when it was last taken. Two
  // workers may run this at once; the row lock serializes them, and the second one updates nothing.
  await pool.query(
    `update crm.comms_outbox
        set status = 'failed',
            last_error = format('Claimed %s times and never reported a result; last claim %s', attempts, coalesce(claimed_at, created_at))
      where workspace_id = $1
        and status = 'claimed'
        and attempts >= $2
        and coalesce(claimed_at, created_at) < now() - make_interval(mins => $3::int)`,
    [user.uid, MAX_CLAIM_ATTEMPTS, RECLAIM_AFTER_MINUTES],
  );

  // One statement: a queued row, or a claim that has stood longer than the reclaim age and still
  // has an attempt left. The update is what decides, so two agents pulling at the same time cannot
  // both take the row: the second one's subquery no longer sees it as claimable.
  const result = await pool.query(
    `update crm.comms_outbox set status = 'claimed', claimed_at = now(), attempts = attempts + 1
      where id in (
        select id from crm.comms_outbox
         where workspace_id = $1
           and (status = 'queued'
                or (status = 'claimed'
                    and attempts < $2
                    and coalesce(claimed_at, created_at) < now() - make_interval(mins => $3::int)))
         order by created_at
         limit $4
         for update skip locked
      )
      returning id, campaign_id, target_id, step_id, channel, address, subject, body, attempts, created_at`,
    [user.uid, MAX_CLAIM_ATTEMPTS, RECLAIM_AFTER_MINUTES, limit],
  );
  return { status: 200, body: { items: result.rows, count: result.rows.length } };
}

const RESULT_STATUSES = ['sent', 'delivered', 'bounced', 'complained', 'replied', 'failed'] as const;

/**
 * What happened to a message we queued. A complaint or an unsubscribe suppresses the address and
 * pauses the campaign; a hard bounce pauses the campaign; a third soft bounce pauses the domain.
 */
export async function recordCommsResults(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const raw = Array.isArray(asRecord(body).results) ? (asRecord(body).results as unknown[]) : [];
  if (!raw.length) return { status: 400, body: { code: 'no_results', error: 'Send at least one result.' } };
  if (raw.length > 100) return { status: 400, body: { code: 'too_many', error: 'At most 100 results in one call.' } };

  const pool = getDbPool();
  const client = await pool.connect();
  const results: Array<Record<string, unknown>> = [];
  try {
    await client.query('begin');
    for (const [index, entry] of raw.entries()) {
      const record = asRecord(entry);
      const id = text(record.id);
      const status = text(record.status) as (typeof RESULT_STATUSES)[number];
      if (!id || !(RESULT_STATUSES as readonly string[]).includes(status)) {
        results.push({ index, id, status: 'rejected', code: 'bad_result' });
        continue;
      }
      const current = (
        await client.query(
          `select id, campaign_id, target_id, channel, address, subject, body, status
             from crm.comms_outbox
            where id = $1 and workspace_id = $2
            for update`,
          [id, user.uid],
        )
      ).rows[0];
      if (!current) {
        results.push({ index, id, status: 'rejected', code: 'unknown_message' });
        continue;
      }

      const nextStatus = status === 'sent' || status === 'delivered' || status === 'complained' || status === 'replied'
        ? 'sent'
        : 'failed';
      let row = current;
      if (current.status === 'claimed') {
        row = (
          await client.query(
            `update crm.comms_outbox
                set status = $3, last_error = $4
              where id = $1 and workspace_id = $2 and status = 'claimed'
              returning id, campaign_id, target_id, channel, address, subject, body`,
            [id, user.uid, nextStatus, text(record.error) || null],
          )
        ).rows[0];
      } else if (current.status === 'sent' && ['bounced', 'complained', 'replied'].includes(status)) {
        if (status === 'bounced') {
          row = (
            await client.query(
              `update crm.comms_outbox set status = 'failed', last_error = $3
                where id = $1 and workspace_id = $2 and status = 'sent'
                returning id, campaign_id, target_id, channel, address, subject, body`,
              [id, user.uid, text(record.error) || 'Message bounced'],
            )
          ).rows[0] ?? current;
        }
      } else if (current.status === 'sent' && ['sent', 'delivered'].includes(status)) {
        results.push({ index, id, status: 'duplicate' });
        continue;
      } else {
        results.push({
          index,
          id,
          status: 'rejected',
          code: current.status === 'queued' ? 'not_claimed' : 'invalid_transition',
        });
        continue;
      }
      if (!row) {
        results.push({ index, id, status: 'rejected', code: 'invalid_transition' });
        continue;
      }

      // The send belongs on the customer's timeline too, exactly once.
      await client.query(
        `insert into crm.comms_events
           (id, workspace_id, external_id, channel, direction, kind, occurred_at, company_id, contact_id,
            address, subject, body, source, campaign_id)
         values ($1, $2, $3, $4, 'out', 'message', now(), null, null, $5, $6, $7, 'campaign', $8)
         on conflict (workspace_id, external_id) do nothing`,
        [randomUUID(), user.uid, `outbox:${row.id}`, row.channel, row.address, row.subject, row.body, row.campaign_id],
      );

      const domain = row.channel === 'email' && typeof row.address === 'string' ? row.address.split('@')[1]?.toLowerCase() ?? null : null;
      if (status === 'bounced') {
        const hard = text(record.bounceKind) === 'hard';
        if (hard) {
          await client.query(
            `update crm.campaigns set status = 'paused', paused_at = now(), pause_reason = 'hard_bounce', updated_at = now()
              where id = $1 and workspace_id = $2 and status = 'running'`,
            [row.campaign_id, user.uid],
          );
        } else if (domain) {
          const bumped = (
            await client.query(
              `insert into crm.email_domain_state (workspace_id, domain, soft_bounces)
               values ($1, $2, 1)
               on conflict (workspace_id, domain) do update set soft_bounces = crm.email_domain_state.soft_bounces + 1
               returning soft_bounces`,
              [user.uid, domain],
            )
          ).rows[0];
          if (Number(bumped?.soft_bounces ?? 0) >= 3) {
            await client.query(
              `update crm.email_domain_state set paused_at = now(), pause_reason = 'soft_bounces'
                where workspace_id = $1 and domain = $2`,
              [user.uid, domain],
            );
          }
        }
      }
      if (status === 'complained') {
        if (row.channel === 'email' && row.address) {
          await client.query(
            `insert into crm.email_suppressions (workspace_id, address, reason)
             values ($1, $2, 'complaint')
             on conflict (workspace_id, address) do nothing`,
            [user.uid, String(row.address).toLowerCase()],
          );
        }
        await client.query(
          `update crm.campaigns set status = 'paused', paused_at = now(), pause_reason = 'complaint', updated_at = now()
            where id = $1 and workspace_id = $2 and status = 'running'`,
          [row.campaign_id, user.uid],
        );
      }
      results.push({ index, id, status });
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  return { status: 200, body: { results } };
}

/**
 * A summary he writes himself after a call, a WhatsApp chat or a meeting. Same table as the
 * agent's messages, so the timeline has one source and one order.
 */
export async function logComms(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const check = validateIngestRecord({
    ...asRecord(body),
    externalId: null,
    direction: asRecord(body).direction ?? 'out',
    occurredAt: asRecord(body).occurredAt ?? new Date().toISOString(),
    source: 'manual',
  });
  if (!check.ok) return { status: 400, body: { code: check.code, error: check.error } };
  const value = check.value;
  if (value.companyId) {
    const found = await getDbPool().query('select 1 from crm.companies where id = $1 and workspace_id = $2', [value.companyId, user.uid]);
    if (!found.rowCount) return { status: 404, body: { code: 'unknown_company', error: 'That company is not in this workspace.' } };
  }
  if (value.contactId) {
    const found = await getDbPool().query('select 1 from crm.contacts where id = $1 and workspace_id = $2', [value.contactId, user.uid]);
    if (!found.rowCount) return { status: 404, body: { code: 'unknown_contact', error: 'That contact is not in this workspace.' } };
  }
  if (value.companyId && value.contactId) {
    const linked = await getDbPool().query(
      'select 1 from crm.contacts where id = $1 and workspace_id = $2 and company_id = $3',
      [value.contactId, user.uid, value.companyId],
    );
    if (!linked.rowCount) return { status: 409, body: { code: 'contact_company_mismatch', error: 'That contact does not belong to the selected company.' } };
  }
  const inserted = await getDbPool().query(
    `insert into crm.comms_events
       (id, workspace_id, external_id, channel, direction, kind, occurred_at, company_id, contact_id,
        address, subject, body, source)
     values ($1, $2, null, $3, $4, $5, $6::timestamptz, $7, $8, $9, $10, $11, 'manual')
     returning id, occurred_at`,
    [
      randomUUID(),
      user.uid,
      value.channel,
      value.direction,
      value.kind,
      value.occurredAt,
      value.companyId,
      value.contactId,
      value.address,
      value.subject,
      value.body,
    ],
  );
  return { status: 200, body: { id: inserted.rows[0].id, occurredAt: inserted.rows[0].occurred_at } };
}

/** One customer's timeline: what they said, what we sent, and the notes he wrote himself. */
export async function readCommsTimeline(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const companyId = text(payload.companyId) || null;
  const contactId = text(payload.contactId) || null;
  if (!companyId && !contactId) {
    return { status: 400, body: { code: 'no_target', error: 'Name a company or a contact.' } };
  }
  const result = await getDbPool().query(
    `select e.id, e.external_id, e.channel, e.direction, e.kind, e.occurred_at,
            case when c.id is not null then e.company_id else null end company_id,
            case when ct.id is not null and (e.company_id is null or ct.company_id = e.company_id)
                 then e.contact_id else null end contact_id,
            e.address, e.subject, e.body, e.source, e.campaign_id
       from crm.comms_events e
       left join crm.companies c on c.id = e.company_id and c.workspace_id = e.workspace_id
       left join crm.contacts ct on ct.id = e.contact_id and ct.workspace_id = e.workspace_id
      where e.workspace_id = $1
        and ($2::text is null or c.id = $2)
        and ($3::text is null or (ct.id = $3 and (e.company_id is null or ct.company_id = e.company_id)))
      order by e.occurred_at desc
      limit 200`,
    [user.uid, companyId, contactId],
  );
  return { status: 200, body: { events: result.rows, count: result.rows.length } };
}

const OUTBOX_STATUSES = ['queued', 'claimed', 'sent', 'failed', 'skipped'] as const;

/**
 * The outgoing queue as its owner sees it: how much waits, what failed and why, which sending domains
 * are paused and how many addresses are never written to again.
 *
 * It only reads. Claiming, retrying and reporting stay with the agent's own actions, so opening the
 * screen can never move a message.
 */
export async function readCommsMonitor(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const status = text(payload.status);
  if (status && !(OUTBOX_STATUSES as readonly string[]).includes(status)) {
    return { status: 400, body: { code: 'bad_status', error: `status must be one of ${OUTBOX_STATUSES.join(', ')}.` } };
  }
  const requested = Number(payload.limit ?? 50);
  const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, Math.floor(requested))) : 50;
  const pool = getDbPool();
  const [messages, counts, domains, suppressions] = await Promise.all([
    pool.query(
      `select o.id, o.channel, o.address, o.subject, o.status, o.attempts, o.last_error as "lastError",
              o.created_at as "createdAt", o.claimed_at as "claimedAt", c.name as "campaignName"
         from crm.comms_outbox o
         left join crm.campaigns c on c.id = o.campaign_id and c.workspace_id = o.workspace_id
        where o.workspace_id = $1 and ($2 = '' or o.status = $2)
        order by o.created_at desc, o.id
        limit $3`,
      [user.uid, status, limit + 1],
    ),
    // A claim past the reclaim age is an agent that took the message and never answered.
    pool.query<{ status: string; count: number; stalled: number; oldest: string }>(
      `select status, count(*)::int as count, min(created_at) as oldest,
              count(*) filter (where status = 'claimed'
                and coalesce(claimed_at, created_at) < now() - make_interval(mins => $2::int))::int as stalled
         from crm.comms_outbox where workspace_id = $1 group by status`,
      [user.uid, RECLAIM_AFTER_MINUTES],
    ),
    pool.query(
      `select domain, soft_bounces as "softBounces", paused_at as "pausedAt", pause_reason as "pauseReason"
         from crm.email_domain_state where workspace_id = $1 and paused_at is not null
        order by paused_at desc limit 50`,
      [user.uid],
    ),
    pool.query<{ count: number }>(
      'select count(*)::int as count from crm.email_suppressions where workspace_id = $1',
      [user.uid],
    ),
  ]);
  const byStatus = new Map(counts.rows.map((row) => [row.status, row]));
  return {
    status: 200,
    body: {
      messages: messages.rows.slice(0, limit),
      hasMore: messages.rows.length > limit,
      counts: Object.fromEntries(OUTBOX_STATUSES.map((name) => [name, byStatus.get(name)?.count ?? 0])),
      stalled: byStatus.get('claimed')?.stalled ?? 0,
      oldestQueuedAt: byStatus.get('queued')?.oldest ?? null,
      pausedDomains: domains.rows,
      suppressedAddresses: suppressions.rows[0]?.count ?? 0,
    },
  };
}
