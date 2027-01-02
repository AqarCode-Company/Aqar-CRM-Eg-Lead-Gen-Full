/**
 * Queued work: today, reading a company's own website and turning what it states into proposals.
 *
 * A run is never one long function. A job is created with one item per company, then small batches
 * of it are worked by repeated calls, so a slow site cannot time a function out and the stop
 * control takes effect between two sites rather than after all of them. The per-domain cap is
 * counted when the job is created: a chain that lists twenty properties on one domain is read once,
 * not twenty times, so a run never looks like a burst from that domain.
 *
 * Nothing here writes to a company record. Every field found lands as a proposal the owner approves
 * one by one, which is the same path the assistant's enrichment uses.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { enrichCompanyFromWebsite } from './assistant.js';
import { newSession, type FetchSession } from './webTools.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export interface JobCompany {
  id: string;
  website: string | null;
}

export interface PlannedItem {
  companyId: string;
  domain: string | null;
  status: 'pending' | 'skipped';
}

/** The job's work list: one item per company, and one item per domain up to the cap. */
export function planJobItems(companies: JobCompany[], perDomainCap: number): PlannedItem[] {
  const cap = Math.max(1, Math.min(10, Math.floor(perDomainCap) || 1));
  const seen = new Map<string, number>();
  const items: PlannedItem[] = [];
  for (const company of companies) {
    const website = (company.website ?? '').trim();
    if (!website) continue;
    let domain: string | null = null;
    try {
      // www and the bare host are the same site; a chain mixes both across its own pages.
      domain = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`)
        .hostname.toLowerCase()
        .replace(/^www\./, '');
    } catch {
      domain = null;
    }
    const used = domain ? seen.get(domain) ?? 0 : 0;
    if (domain && used >= cap) {
      items.push({ companyId: company.id, domain, status: 'skipped' });
      continue;
    }
    if (domain) seen.set(domain, used + 1);
    items.push({ companyId: company.id, domain, status: 'pending' });
  }
  return items;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Queue a run over every company that has a website. Nothing is fetched yet. */
export async function createExtractionJob(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const cap = Math.max(1, Math.min(5, Math.floor(Number(payload.perDomainCap ?? 1)) || 1));
  const pool = getDbPool();
  const companies = (
    await pool.query<JobCompany>(
      `select id, website from crm.companies
        where workspace_id = $1 and is_deleted = false and website is not null and website <> ''
        order by name_ar`,
      [user.uid],
    )
  ).rows;
  if (!companies.length) {
    return { status: 422, body: { code: 'no_sites', error: 'No company in this workspace has a website.' } };
  }
  const items = planJobItems(companies, cap);
  const pending = items.filter((item) => item.status === 'pending').length;
  const skipped = items.length - pending;
  const id = randomUUID();

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `insert into crm.jobs (id, workspace_id, kind, status, total, skipped, per_domain_cap)
       values ($1, $2, 'extract_sites', 'queued', $3, $4, $5)`,
      [id, user.uid, pending, skipped, cap],
    );
    for (const [position, item] of items.entries()) {
      await client.query(
        `insert into crm.job_items (id, workspace_id, job_id, company_id, domain, position, status)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [randomUUID(), user.uid, id, item.companyId, item.domain, position, item.status],
      );
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  return { status: 200, body: { id, total: pending, skipped, perDomainCap: cap } };
}

export async function listJobs(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query(
    `select id, kind, status, total, done, failed, skipped, proposals, per_domain_cap,
            stop_requested, last_error, started_at, finished_at, created_at, updated_at
       from crm.jobs where workspace_id = $1 order by created_at desc limit 20`,
    [user.uid],
  );
  return { status: 200, body: { jobs: result.rows } };
}

export async function getJob(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which job?' } };
  const pool = getDbPool();
  const job = (await pool.query(
    'select * from crm.jobs where id = $1 and workspace_id = $2',
    [id, user.uid],
  )).rows[0];
  if (!job) return { status: 404, body: { code: 'not_found', error: 'No such job.' } };
  const items = (
    await pool.query(
      `select i.id, i.company_id, c.name_ar, i.domain, i.status, i.proposals, i.error, i.finished_at
         from crm.job_items i
         join crm.companies c on c.id = i.company_id and c.workspace_id = i.workspace_id
        where i.job_id = $1 and i.workspace_id = $2
        order by i.position
        limit 200`,
      [id, user.uid],
    )
  ).rows;
  return { status: 200, body: { job, items } };
}

/**
 * Write a job's counters and its status from its item rows, in one statement.
 *
 * Counting in one statement and writing in another let two workers each count and each write, so the
 * slower worker's older count landed last: the run reported done = 2 with three terminal items, and a
 * stale count could also move a finished job back to running, which is worse - the next step picks
 * the job up again. Both are guarded here: the numbers are counted inside the statement that writes
 * them, the counters are monotonic through greatest(), and a job that has reached done or stopped
 * stays there. Inside one job an item only moves from running to a terminal state, so neither can
 * legitimately go backwards.
 */
export async function applyJobProgress(
  pool: ReturnType<typeof getDbPool>,
  id: string,
  workspaceId: string,
): Promise<Record<string, any>> {
  return (
    await pool.query(
      `with counted as (
         select count(*) filter (where i.status = 'pending')::int pending,
                count(*) filter (where i.status in ('done','failed'))::int finished,
                count(*) filter (where i.status = 'failed')::int failed,
                count(*) filter (where i.status = 'running')::int running,
                coalesce(sum(i.proposals), 0)::int proposals
           from crm.job_items i
           join crm.companies c on c.id = i.company_id and c.workspace_id = i.workspace_id
          where i.job_id = $1 and i.workspace_id = $2
       )
       update crm.jobs j
          set status = case
                         when j.status in ('done','stopped') then j.status
                         when j.stop_requested then 'stopped'
                         when counted.pending = 0 and counted.running = 0 then 'done'
                         else 'running'
                       end,
              done = greatest(j.done, counted.finished),
              failed = greatest(j.failed, counted.failed),
              proposals = greatest(j.proposals, counted.proposals),
              finished_at = case
                              when j.stop_requested or (counted.pending = 0 and counted.running = 0)
                                then coalesce(j.finished_at, now())
                              else j.finished_at
                            end,
              updated_at = now()
         from counted
        where j.id = $1 and j.workspace_id = $2
        returning j.id, j.status, j.total, j.done, j.failed, j.skipped, j.proposals, j.per_domain_cap`,
      [id, workspaceId],
    )
  ).rows[0];
}

/**
 * Work the next few sites. Two per call by default: enough to make progress, short enough that a
 * slow site cannot hold the function open. The stop flag is read before each item, so pressing
 * stop ends the run at the next site boundary and not one site later.
 */
export async function runJobStep(user: AuthUser, body: unknown, session: FetchSession = newSession()): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which job?' } };
  const batch = Math.max(1, Math.min(5, Math.floor(Number(payload.batch ?? 2)) || 2));
  const pool = getDbPool();

  // Claim work in one short transaction. The job row serializes batch claims for
  // this job; SKIP LOCKED also protects item claims if the strategy is expanded.
  // Network/provider work happens only after commit, never while holding DB locks.
  const client = await pool.connect();
  let job: Record<string, any> | undefined;
  let items: Array<{ id: string; company_id: string }> = [];
  try {
    await client.query('begin');
    job = (await client.query(
      'select * from crm.jobs where id = $1 and workspace_id = $2 for update',
      [id, user.uid],
    )).rows[0] as Record<string, any> | undefined;
    if (!job) {
      await client.query('rollback');
      return { status: 404, body: { code: 'not_found', error: 'No such job.' } };
    }
    if (job.status === 'done' || job.status === 'stopped') {
      await client.query('commit');
      return { status: 200, body: { job, worked: 0, note: 'This job is finished.' } };
    }
    if (job.stop_requested) {
      const stopped = (await client.query(
        `update crm.jobs set status = 'stopped', finished_at = now(), updated_at = now()
          where id = $1 and workspace_id = $2 returning *`,
        [id, user.uid],
      )).rows[0];
      await client.query('commit');
      return { status: 200, body: { job: stopped, worked: 0, stopped: true } };
    }

    items = (await client.query(
      // The claim carries a lease: `started_at` is when the claim was taken, and a row whose lease
      // has expired is claimable again by this same statement. That makes recovery self-healing -
      // a worker that dies mid-item needs no reaper, no heartbeat and no cron; the next worker
      // picks the item up once its lease lapses. The duration is sized from the work: a batch is at
      // most 5 items, one item costs at most a robots fetch (6s) plus a page fetch (8s) plus a
      // retry, so a whole batch finishes well inside 5 minutes. 15 minutes is about 3x that: long
      // enough that a live worker never loses an item it is still processing, short enough that a
      // dead one blocks the work for minutes rather than forever.
      `with claimable as (
         select i.id
           from crm.job_items i
           join crm.companies c on c.id = i.company_id and c.workspace_id = i.workspace_id
          where i.job_id = $1 and i.workspace_id = $2
            and (
              i.status = 'pending'
              or (
                i.status = 'running'
                and (i.started_at is null or i.started_at < now() - interval '15 minutes')
              )
            )
          order by i.position
          limit $3
          for update of i skip locked
       )
       update crm.job_items i
          set status = 'running', started_at = now()
         from claimable
        where i.id = claimable.id and i.job_id = $1 and i.workspace_id = $2
          and (
            i.status = 'pending'
            or (
              i.status = 'running'
              and (i.started_at is null or i.started_at < now() - interval '15 minutes')
            )
          )
       returning i.id, i.company_id`,
      [id, user.uid, batch],
    )).rows as Array<{ id: string; company_id: string }>;
    await client.query(
      `update crm.jobs
          set status = 'running', started_at = coalesce(started_at, now()), updated_at = now()
        where id = $1 and workspace_id = $2`,
      [id, user.uid],
    );
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  let worked = 0;
  let found = 0;
  let failed = 0;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const stop = (await pool.query(
      'select stop_requested from crm.jobs where id = $1 and workspace_id = $2',
      [id, user.uid],
    )).rows[0];
    if (stop?.stop_requested) {
      // This worker claimed the whole batch up front. Return the unstarted tail
      // to pending so a stop request cannot strand work in the running state.
      const unstartedIds = items.slice(index).map((claimed) => claimed.id);
      if (unstartedIds.length) {
        await pool.query(
          `update crm.job_items
              set status = 'pending', started_at = null
            where id = any($1::text[]) and job_id = $2 and workspace_id = $3 and status = 'running'`,
          [unstartedIds, id, user.uid],
        );
      }
      break;
    }
    try {
      const result = await enrichCompanyFromWebsite(user, { companyId: item.company_id }, session);
      const proposal = (result.body as { proposal?: { id?: string } } | null)?.proposal;
      const note = (result.body as { note?: string } | null)?.note;
      if (result.status === 200 && proposal?.id) {
        found += 1;
        await pool.query(
          `update crm.job_items set status = 'done', proposals = 1, finished_at = now()
            where id = $1 and job_id = $2 and workspace_id = $3 and status = 'running'`,
          [item.id, id, user.uid],
        );
      } else if (result.status === 200) {
        await pool.query(
          `update crm.job_items set status = 'done', error = $4, finished_at = now()
            where id = $1 and job_id = $2 and workspace_id = $3 and status = 'running'`,
          [item.id, id, user.uid, note ?? 'nothing found'],
        );
      } else {
        failed += 1;
        await pool.query(
          `update crm.job_items set status = 'failed', error = $4, finished_at = now()
            where id = $1 and job_id = $2 and workspace_id = $3 and status = 'running'`,
          [item.id, id, user.uid, text((result.body as { error?: string } | null)?.error) || `HTTP ${result.status}`],
        );
      }
    } catch (err) {
      failed += 1;
      await pool.query(
        `update crm.job_items set status = 'failed', error = $4, finished_at = now()
          where id = $1 and job_id = $2 and workspace_id = $3 and status = 'running'`,
        [item.id, id, user.uid, err instanceof Error ? err.message.slice(0, 400) : 'failed'],
      );
    }
    worked += 1;
  }

  const updated = await applyJobProgress(pool, id, user.uid);
  return { status: 200, body: { job: updated, worked, found, failed } };
}

/** Ask a running job to stop. It ends at the next site boundary, not mid-fetch. */
export async function stopJob(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which job?' } };
  const result = await getDbPool().query(
    `update crm.jobs
        set stop_requested = true,
            status = case when status = 'queued' then 'stopped' else status end,
            finished_at = case when status = 'queued' then now() else finished_at end,
            updated_at = now()
      where id = $1 and workspace_id = $2
      returning id, status, stop_requested`,
    [id, user.uid],
  );
  if (!result.rowCount) return { status: 404, body: { code: 'not_found', error: 'No such job.' } };
  return { status: 200, body: { job: result.rows[0] } };
}
