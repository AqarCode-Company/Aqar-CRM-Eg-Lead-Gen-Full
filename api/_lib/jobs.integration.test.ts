import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withConstraintRetry } from '../../tests/support/constraintDdl';
import { newSession } from './webTools';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * A job against a real database: the work list is capped per domain, a batch is worked and counted,
 * a site that cannot be read fails its own item without sinking the run, and stop takes effect.
 * The companies point at an address that cannot resolve, so no real site is touched.
 */
integration('extraction jobs', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `jobtest-${run}`;
  const foreignWs = `jobtest-foreign-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let mod: typeof import('./jobs');
  let pool: ReturnType<typeof import('./db').getDbPool>;

  const runStep = (body: unknown) => mod.runJobStep(user, body, newSession({
    fetcher: async () => new Response('', { status: 404 }),
    hostCheck: async () => true,
    sleep: async () => undefined,
    delayMs: 0,
  }));

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    mod = await import('./jobs');
    pool = db.getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)', [ws, `${ws}@example.invalid`]);
    const companies: Array<[string, string, string]> = [
      [`${ws}-a1`, 'https://chain.example/hotel-1', 'فندق أ'],
      [`${ws}-a2`, 'https://www.chain.example/hotel-2', 'فندق ب'],
      [`${ws}-b1`, 'https://unreachable.invalid', 'فندق ج'],
      [`${ws}-c1`, '', 'بلا موقع'],
    ];
    for (const [id, website, name] of companies) {
      await pool.query(
        `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, website)
         values ($1,$2,$3,'t','t',$4)`,
        [id, ws, name, website || null],
      );
    }
  });

  afterAll(async () => {
    await pool.query('delete from crm.job_items where id = $1', [`${ws}-company-mismatch-item`]);
    await pool.query('delete from crm.workspaces where id = $1', [foreignWs]);
    await pool.query('delete from crm.workspaces where id = $1', [ws]);
    await pool.end();
  });

  it('queues one read per domain and counts what it skipped', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 1 });
    expect(created.status).toBe(200);
    const body = created.body as { id: string; total: number; skipped: number };
    expect(body.total).toBe(2);
    expect(body.skipped).toBe(1);
    const items = await pool.query('select company_id, status from crm.job_items where job_id = $1 order by position', [body.id]);
    expect(items.rows.map((row) => row.status)).toEqual(['pending', 'skipped', 'pending']);
  });

  it('works a batch, records the failure on its own item, and finishes', async () => {
    const job = (await pool.query('select id from crm.jobs where workspace_id = $1', [ws])).rows[0];
    const step = await runStep({ id: job.id, batch: 5 });
    expect(step.status).toBe(200);
    const body = step.body as { job: { status: string; done: number; failed: number; total: number } };
    // A site that cannot be read is a finished item with a reason, not a crashed run.
    expect(body.job.done).toBe(2);
    expect(body.job.status).toBe('done');
    const finished = await pool.query(
      `select status, error from crm.job_items where job_id = $1 and status <> 'skipped'`,
      [job.id],
    );
    expect(finished.rows.every((row) => row.status === 'done')).toBe(true);
    expect(finished.rows.some((row) => row.error)).toBe(true);
  });


  it('atomically claims items when two workers step the same job concurrently', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;

    const [first, second] = await Promise.all([
      runStep({ id, batch: 5 }),
      runStep({ id, batch: 5 }),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const worked = (first.body as { worked: number }).worked
      + (second.body as { worked: number }).worked;
    expect(worked).toBe(3);

    const rows = await pool.query(
      `select status, count(*)::int n
         from crm.job_items
        where job_id = $1 and workspace_id = $2
        group by status`,
      [id, ws],
    );
    expect(rows.rows.some((row) => row.status === 'pending' || row.status === 'running')).toBe(false);
    expect(rows.rows.reduce((sum, row) => sum + row.n, 0)).toBe(3);
    const job = await pool.query(
      'select status, done from crm.jobs where id = $1 and workspace_id = $2',
      [id, ws],
    );
    expect(job.rows[0].status).toBe('done');
    expect(job.rows[0].done).toBe(3);
  });

  it('keeps the counters right when two workers step the same job repeatedly', async () => {
    // The counters used to be counted in one statement and written back in another, so two workers
    // could each count and each write, and the slower worker's older count landed last: the run
    // reported done = 2 with three terminal items. Rounds hit that window; the fix makes it
    // impossible, because the numbers are counted inside the statement that writes them.
    for (let round = 0; round < 3; round += 1) {
      const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
      const id = (created.body as { id: string }).id;
      await Promise.all([
        runStep({ id, batch: 5 }),
        runStep({ id, batch: 5 }),
      ]);
      const job = await pool.query(
        'select status, done from crm.jobs where id = $1 and workspace_id = $2',
        [id, ws],
      );
      expect({ round, status: job.rows[0].status, done: job.rows[0].done })
        .toEqual({ round, status: 'done', done: 3 });
    }
  });

  it('does not reopen a finished job when a slower worker lands last', async () => {
    // The stale view the race produces: the job row already says done, and a slow worker's statement
    // still sees one of the items as pending. Counting and writing in one statement is not enough on
    // its own - without a guard the older view writes status = running over a finished job, and the
    // next step picks the work up again. This calls the statement directly, because runJobStep
    // returns before it on a finished job.
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    await runStep({ id, batch: 5 });
    await pool.query(
      `update crm.job_items set status = 'pending', finished_at = null
        where id = (select id from crm.job_items
                     where job_id = $1 and workspace_id = $2 and status = 'done'
                     order by position limit 1)`,
      [id, ws],
    );

    const row = await mod.applyJobProgress(pool, id, ws);
    expect(row.status).toBe('done');
    expect(row.done).toBe(3);
  });

  it('repairs a counter a slower worker left behind', async () => {
    // The state the race produced, written directly: three terminal items and a job that says two.
    // The job is still running here - a finished job returns before it touches the counters - so the
    // next step is the one that has to correct the number.
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    await pool.query(
      `update crm.jobs set status = 'running', done = 2 where id = $1 and workspace_id = $2`,
      [id, ws],
    );
    await pool.query(
      `update crm.job_items set status = 'done', finished_at = now()
        where job_id = $1 and workspace_id = $2 and status = 'pending'`,
      [id, ws],
    );

    const step = await runStep({ id, batch: 5 });
    expect(step.status).toBe(200);
    const job = await pool.query(
      'select status, done from crm.jobs where id = $1 and workspace_id = $2',
      [id, ws],
    );
    expect(job.rows[0]).toEqual({ status: 'done', done: 3 });
  });

  it('claims an item whose lease expired, and processes it exactly once', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    // A worker claimed this item and died: it is running with a lease that has long lapsed.
    await pool.query(
      `update crm.job_items set status = 'running', started_at = now() - interval '30 minutes'
        where id = (select id from crm.job_items where job_id = $1 and status = 'pending' order by position limit 1)`,
      [id],
    );

    const step = await runStep({ id, batch: 5 });
    expect(step.status).toBe(200);
    expect((step.body as { worked: number }).worked).toBe(3);
    const rows = await pool.query(
      'select status, proposals from crm.job_items where job_id = $1',
      [id],
    );
    expect(rows.rows.every((row) => row.status === 'done' || row.status === 'skipped')).toBe(true);
    expect(rows.rows.every((row) => (row.proposals ?? 0) <= 1)).toBe(true);
    const job = await pool.query('select status, done from crm.jobs where id = $1', [id]);
    expect(job.rows[0].status).toBe('done');
    expect(job.rows[0].done).toBe(3);
  });

  it('does not claim an item whose lease is still valid', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    const claimedAt = Date.now();
    await pool.query(
      `update crm.job_items set status = 'running', started_at = now()
        where id = (select id from crm.job_items where job_id = $1 and status = 'pending' order by position limit 1)`,
      [id],
    );

    const step = await runStep({ id, batch: 5 });
    expect((step.body as { worked: number }).worked).toBe(2);
    const held = await pool.query(
      `select status, started_at from crm.job_items where job_id = $1 and status = 'running'`,
      [id],
    );
    expect(held.rows).toHaveLength(1);
    expect(new Date(held.rows[0].started_at).getTime()).toBeGreaterThanOrEqual(claimedAt - 2000);
    const job = await pool.query('select status from crm.jobs where id = $1', [id]);
    expect(job.rows[0].status).toBe('running');

    // Leave the workspace clean for the tests that follow.
    await pool.query(`update crm.job_items set status = 'done', finished_at = now() where job_id = $1 and status = 'running'`, [id]);
    await pool.query(`update crm.jobs set status = 'done', finished_at = now() where id = $1`, [id]);
  });

  it('recovers a whole batch from a worker that died after claiming it', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    await pool.query(
      `update crm.job_items set status = 'running', started_at = now() - interval '30 minutes'
        where job_id = $1 and status = 'pending'`,
      [id],
    );

    const step = await runStep({ id, batch: 5 });
    expect((step.body as { worked: number }).worked).toBe(3);
    const job = await pool.query('select status, done from crm.jobs where id = $1', [id]);
    expect(job.rows[0].status).toBe('done');
    expect(job.rows[0].done).toBe(3);
  });

  it('never returns, processes, or counts a legacy cross-workspace job item', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;

    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)',
      [foreignWs, `${foreignWs}@example.invalid`],
    );
    const foreignCompanyId = `${foreignWs}-company`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, website)
       values ($1,$2,'شركة خارجية','t','t','https://foreign.invalid')`,
      [foreignCompanyId, foreignWs],
    );

    // Model a pre-existing invalid row: NOT VALID composite constraints still protect new writes,
    // but historical rows must remain invisible to every specialized job handler. The drop, insert
    // and re-add run as one retryable unit: dropping a constraint takes an exclusive lock on this
    // table and adding it locks crm.jobs, so a suite running beside this one can deadlock with us
    // (see tests/support/constraintDdl.ts).
    await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint if exists job_items_workspace_job_fk');
      await client.query(
        `insert into crm.job_items (id, workspace_id, job_id, company_id, domain, position, status)
         values ($1,$2,$3,$4,'foreign.invalid',999,'pending')`,
        [`${foreignWs}-item`, foreignWs, id, foreignCompanyId],
      );
      await client.query(
        `alter table crm.job_items add constraint job_items_workspace_job_fk
         foreign key (workspace_id, job_id) references crm.jobs (workspace_id, id)
         on delete cascade not valid`,
      );
    });

    // Also model a corrupt child whose workspace/job are valid but whose company belongs elsewhere.
    // This exercises the second composite FK independently from the job ownership constraint.
    await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint if exists job_items_workspace_company_fk');
      await client.query(
        `insert into crm.job_items (id, workspace_id, job_id, company_id, domain, position, status)
         values ($1,$2,$3,$4,'foreign.invalid',1000,'pending')`,
        [`${ws}-company-mismatch-item`, ws, id, foreignCompanyId],
      );
      await client.query(
        `alter table crm.job_items add constraint job_items_workspace_company_fk
         foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
         on delete cascade not valid`,
      );
    });

    const detail = await mod.getJob(user, { id });
    expect(detail.status).toBe(200);
    const visibleItems = (detail.body as { items: Array<{ id: string }> }).items;
    expect(visibleItems.some((item) => item.id === `${foreignWs}-item`)).toBe(false);
    expect(visibleItems.some((item) => item.id === `${ws}-company-mismatch-item`)).toBe(false);

    const step = await runStep({ id, batch: 5 });
    expect(step.status).toBe(200);
    expect((step.body as { job: { status: string } }).job.status).toBe('done');

    const foreignItem = await pool.query(
      'select status from crm.job_items where id = $1 and workspace_id = $2',
      [`${foreignWs}-item`, foreignWs],
    );
    expect(foreignItem.rows[0].status).toBe('pending');
    const mismatchedCompanyItem = await pool.query(
      'select status from crm.job_items where id = $1 and workspace_id = $2',
      [`${ws}-company-mismatch-item`, ws],
    );
    expect(mismatchedCompanyItem.rows[0].status).toBe('pending');
  });

  it('stops a fresh job at the next boundary and does no further work', async () => {
    const created = await mod.createExtractionJob(user, { perDomainCap: 5 });
    const id = (created.body as { id: string }).id;
    await mod.stopJob(user, { id });
    const step = await runStep({ id, batch: 5 });
    const body = step.body as { worked: number; job: { status: string } };
    expect(body.worked).toBe(0);
    expect(body.job.status).toBe('stopped');
    const pending = await pool.query("select count(*)::int n from crm.job_items where job_id = $1 and status = 'pending'", [id]);
    expect(pending.rows[0].n).toBeGreaterThan(0);
  });
});
