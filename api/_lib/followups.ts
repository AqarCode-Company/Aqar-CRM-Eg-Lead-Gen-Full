/**
 * Follow-ups: who was written to and has not answered, how many attempts the current round holds, and
 * when the next one is due.
 *
 * Nothing is stored for this but the conversation itself. Every figure is read from crm.comms_events
 * and the finished activities, so a message the agent sends and a call he logs by hand count the same.
 * The one thing written here is his decision to start another round, kept on the company's timeline.
 * Nothing in this file sends a message.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { scopeClauses } from './scope.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

/** A round is this many attempts; after them nothing more is due until he decides. */
export const ATTEMPTS_PER_ROUND = 4;
/** The days between one attempt and the next. */
export const DAYS_BETWEEN = 7;
const MAX_ROWS = 50;
/** Marks the timeline note that opens a new round. */
const ROUND_PREFIX = 'followup-round:';

export const FOLLOWUP_STATES = ['replied', 'decide', 'due', 'waiting'] as const;
export type FollowupState = (typeof FOLLOWUP_STATES)[number];

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/**
 * One row per company in conversation, for a statement whose `$1` is the workspace.
 *
 * Two messages on one day are one attempt. A reply or a meeting ends the round, and so does his
 * decision to start again. A company that is won, lost or put off is not followed up, and neither is
 * one whose address asked not to be written to.
 */
const followupRows = (clauses: string[]) => `
  with touches as (
    select e.company_id, e.occurred_at as at, e.direction, e.channel, coalesce(nullif(btrim(e.subject), ''), e.body) as said
      from crm.comms_events e
     where e.workspace_id = $1 and e.company_id is not null and e.channel <> 'note'
    union all
    select a.company_id, a.occurred_at, case when a.type = 'meeting' then 'in' else 'out' end, a.type, a.summary
      from crm.activities a
     where a.workspace_id = $1 and a.is_completed and a.type in ('call', 'whatsapp', 'email', 'meeting')
  ), rounds as (
    select e.company_id, max(e.occurred_at) as restarted_at
      from crm.comms_events e
     where e.workspace_id = $1 and e.channel = 'note' and e.external_id like '${ROUND_PREFIX}%'
     group by 1
  ), edges as (
    select t.company_id, r.restarted_at,
           max(t.at) filter (where t.direction = 'in') as last_in,
           max(t.at) filter (where t.direction = 'out') as last_out
      from touches t
      left join rounds r on r.company_id = t.company_id
     group by 1, 2
  ), counted as (
    select e.*,
           (select count(distinct (t.at at time zone w.timezone)::date)::int
              from touches t
             where t.company_id = e.company_id and t.direction = 'out'
               and t.at > coalesce(greatest(e.last_in, e.restarted_at), '-infinity')) as attempts,
           latest.channel, left(latest.said, 200) as said
      from edges e
      join crm.workspaces w on w.id = $1
      left join lateral (
        select t.channel, t.said from touches t
         where t.company_id = e.company_id and t.direction = 'out'
         order by t.at desc limit 1) latest on true
  )
  select c.id, coalesce(nullif(btrim(coalesce(c.name_ar, '')), ''), c.name_en, c.id) as name,
         f.attempts, f.channel, f.said, f.last_out, f.last_in,
         f.last_out + make_interval(days => ${DAYS_BETWEEN}) as next_at,
         case
           when f.last_in is not null and f.last_in > coalesce(greatest(f.last_out, f.restarted_at), '-infinity') then 'replied'
           when f.attempts >= ${ATTEMPTS_PER_ROUND} then 'decide'
           when f.last_out + make_interval(days => ${DAYS_BETWEEN}) <= now() then 'due'
           else 'waiting'
         end as state
    from counted f
    join crm.companies c on c.workspace_id = $1 and c.id = f.company_id
   where ${[
     'c.is_deleted = false',
     'c.is_demo = false',
     "coalesce(c.current_stage_code, 'new') not in ('won', 'lost', 'deferred')",
     `not exists (
        select 1 from crm.email_suppressions s
         where s.workspace_id = $1 and s.address = lower(btrim(c.email)) and s.reason in ('complaint', 'unsubscribe', 'manual'))`,
     ...clauses,
   ].join(' and ')}`;

interface FollowupRow {
  id: string;
  name: string;
  attempts: number;
  channel: string | null;
  said: string | null;
  last_out: string | null;
  last_in: string | null;
  next_at: string | null;
  state: FollowupState;
}

/** The follow-ups of the market and place in the header: how many in each state, and the first to act on. */
export async function followupsList(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const params: unknown[] = [user.uid];
  const clauses = scopeClauses(record(body), 'c', (value) => `$${params.push(value)}`);
  const rows = await getDbPool().query<FollowupRow & { in_state: number }>(
    `select f.*, count(*) over (partition by f.state)::int as in_state
       from (${followupRows(clauses)}) f
      order by array_position(array['${FOLLOWUP_STATES.join("','")}'], f.state), coalesce(f.next_at, f.last_in), f.id`,
    params,
  );
  const counts: Record<FollowupState, number> = { replied: 0, decide: 0, due: 0, waiting: 0 };
  for (const row of rows.rows) counts[row.state] = row.in_state;
  return {
    status: 200,
    body: {
      counts,
      attemptsPerRound: ATTEMPTS_PER_ROUND,
      items: rows.rows.slice(0, MAX_ROWS).map((row) => ({
        id: row.id,
        name: row.name,
        state: row.state,
        attempts: row.attempts,
        lastChannel: row.channel,
        lastSaid: row.said,
        lastOutAt: row.last_out,
        lastInAt: row.last_in,
        nextAt: row.next_at,
      })),
    },
  };
}

/** His decision after the last attempt: another round. Refused while a round still has attempts left. */
export async function followupRestart(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const raw = record(body).companyId;
  const companyId = typeof raw === 'string' ? raw.slice(0, 200) : '';
  if (!companyId) return { status: 400, body: { code: 'no_company', error: 'Which company?' } };
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    // The company row is the lock: a second press waits here, then finds the round already open.
    const company = await client.query(
      'select 1 from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false for update',
      [companyId, user.uid],
    );
    if (!company.rowCount) {
      await client.query('rollback');
      return { status: 404, body: { code: 'not_found', error: 'No such company.' } };
    }
    const now = await client.query<{ state: FollowupState }>(followupRows(['c.id = $2']), [user.uid, companyId]);
    if (now.rows[0]?.state !== 'decide') {
      await client.query('rollback');
      return { status: 409, body: { code: 'round_open', error: 'This company is not waiting for a decision.' } };
    }
    const id = randomUUID();
    await client.query(
      `insert into crm.comms_events
         (id, workspace_id, external_id, channel, direction, kind, occurred_at, company_id, body, source)
       values ($1, $2, $3, 'note', 'out', 'note', clock_timestamp(), $4, $5, 'manual')`,
      [id, user.uid, `${ROUND_PREFIX}${id}`, companyId, 'جولة متابعة جديدة'],
    );
    await client.query('commit');
    return { status: 200, body: { companyId, attempts: 0 } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
