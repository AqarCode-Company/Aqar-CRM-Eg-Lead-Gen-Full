import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('follow-ups (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `followup-a-${run}`;
  const other = `followup-b-${run}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const id = (name: string) => `${ws}-${name}`;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let api: typeof import('./followups');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    api = await import('./followups');
    for (const owner of [ws, other]) {
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [owner, `${owner}@example.invalid`]);
      await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'h', 'h')", [`${owner}-s`, owner]);
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [`${owner}-eg`, owner],
      );
      for (const name of ['c1', 'c2']) {
        await pool.query(
          'insert into crm.companies (id, workspace_id, name_ar, email, sector_id, country_id) values ($1, $2, $3, $4, $5, $6)',
          [`${owner}-${name}`, owner, name, `${name}@${owner}.invalid`, `${owner}-s`, `${owner}-eg`],
        );
      }
    }
  });

  beforeEach(async () => {
    await pool.query('delete from crm.comms_events where workspace_id = any($1)', [[ws, other]]);
    await pool.query('delete from crm.activities where workspace_id = $1', [ws]);
    await pool.query('delete from crm.email_suppressions where workspace_id = $1', [ws]);
    await pool.query("update crm.companies set current_stage_code = 'new' where workspace_id = $1", [ws]);
  });

  const say = (daysAgo: number, direction: 'in' | 'out' = 'out', company = 'c1', owner = ws, channel = 'email') =>
    pool.query(
      `insert into crm.comms_events (id, workspace_id, channel, direction, occurred_at, company_id, subject)
       values ($1, $2, $3, $4, now() - make_interval(days => $5), $6, $7)`,
      [randomUUID(), owner, channel, direction, daysAgo, `${owner}-${company}`, `${daysAgo} days ago`],
    );
  const list = async (as = user) =>
    (await api.followupsList(as, {})).body as { counts: Record<string, number>; items: Array<Record<string, unknown>> };

  it('waits a week between attempts, then asks for the next one', async () => {
    await say(6);
    expect((await list()).items).toMatchObject([{ id: id('c1'), state: 'waiting', attempts: 1 }]);
    await say(8, 'out', 'c2');
    const { items, counts } = await list();
    expect(items).toMatchObject([
      { id: id('c2'), state: 'due', attempts: 1, lastSaid: '8 days ago', lastChannel: 'email' },
      { id: id('c1'), state: 'waiting' },
    ]);
    expect(counts).toEqual({ replied: 0, decide: 0, due: 1, waiting: 1 });
  });

  it('counts one attempt a day, a logged call too, and never a note or a planned call', async () => {
    await say(20);
    await say(20);
    await say(9, 'out', 'c1', ws, 'note');
    await pool.query(
      `insert into crm.activities (id, workspace_id, company_id, type, occurred_at, is_completed)
       values ($1, $2, $3, 'call', now() - interval '10 days', true), ($4, $2, $3, 'call', now(), false)`,
      [id('a1'), ws, id('c1'), id('a2')],
    );
    expect((await list()).items).toMatchObject([{ state: 'due', attempts: 2, lastChannel: 'call' }]);
  });

  it('stops after four and waits for the decision, which opens one new round', async () => {
    for (const days of [40, 30, 20]) await say(days);
    expect((await api.followupRestart(user, { companyId: id('c1') })).status).toBe(409);
    await say(10);
    expect((await list()).items).toMatchObject([{ state: 'decide', attempts: 4 }]);

    const pressed = await Promise.all([1, 2].map(() => api.followupRestart(user, { companyId: id('c1') })));
    expect(pressed.filter((result) => result.status === 200)).toHaveLength(1);
    expect((await list()).items).toMatchObject([{ state: 'due', attempts: 0 }]);
    await say(0);
    expect((await list()).items).toMatchObject([{ state: 'waiting', attempts: 1 }]);
  });

  it('puts a reply first, and starts counting again once it is answered', async () => {
    for (const days of [40, 30, 20, 10]) await say(days);
    await say(5, 'in');
    expect((await list()).items).toMatchObject([{ state: 'replied' }]);
    await say(1);
    expect((await list()).items).toMatchObject([{ state: 'waiting', attempts: 1 }]);
  });

  it('leaves out closed companies and addresses that asked not to be written to', async () => {
    await say(10);
    await say(10, 'out', 'c2');
    await pool.query("update crm.companies set current_stage_code = 'deferred' where id = $1", [id('c1')]);
    await pool.query("insert into crm.email_suppressions (workspace_id, address, reason) values ($1, $2, 'unsubscribe')", [ws, `c2@${ws}.invalid`]);
    expect(await list()).toMatchObject({ items: [], counts: { due: 0 } });
  });

  it('never reads or changes another workspace', async () => {
    for (const days of [40, 30, 20, 10]) await say(days, 'out', 'c1', other);
    expect((await list()).items).toEqual([]);
    expect((await api.followupRestart(user, { companyId: `${other}-c1` })).status).toBe(404);
    const untouched = await list({ ...user, uid: other });
    expect(untouched.items).toMatchObject([{ state: 'decide' }]);
  });
});
