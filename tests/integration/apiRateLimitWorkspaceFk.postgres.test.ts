import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * `0031` added `api_rate_limits_workspace_fk` as `NOT VALID` and nothing validated it, so the
 * constraint was enforced for new writes only and the catalog still called it unvalidated.
 * `0035` validates it after refusing to run when an orphan row exists.
 *
 * This asserts the end state rather than the statement: the constraint exists and PostgreSQL marks
 * it valid. It fails against a database migrated only through `0034`, which is the point.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('api_rate_limits tenant foreign key is validated', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `rate-limit-fk-${run}`;
  let pool: ReturnType<typeof import('../../api/_lib/db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('../../api/_lib/db');
    pool = db.getDbPool();
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.api_rate_limits where workspace_id like $1', [`${workspace}%`]);
    await pool.query('delete from crm.workspaces where id like $1', [`${workspace}%`]);
    const db = await import('../../api/_lib/db');
    await db.closeDbPool();
  });

  it('has the constraint on the table and marked valid', async () => {
    const found = await pool.query<{ convalidated: boolean; contype: string }>(
      `select convalidated, contype
         from pg_constraint
        where conrelid = 'crm.api_rate_limits'::regclass
          and conname = 'api_rate_limits_workspace_fk'`,
    );
    expect(found.rowCount).toBe(1);
    expect(found.rows[0].contype).toBe('f');
    expect(found.rows[0].convalidated).toBe(true);
  });

  it('refuses a counter row for a workspace that does not exist', async () => {
    await expect(
      pool.query(
        `insert into crm.api_rate_limits (workspace_id, action, window_started_at, request_count)
         values ($1, 'email-send', now(), 1)`,
        [`${workspace}-missing`],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('still accepts a counter row for a workspace that does exist', async () => {
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [
      workspace,
      `${workspace}@example.invalid`,
    ]);
    await pool.query(
      `insert into crm.api_rate_limits (workspace_id, action, window_started_at, request_count)
       values ($1, 'email-send', now(), 1)`,
      [workspace],
    );
    const stored = await pool.query('select request_count from crm.api_rate_limits where workspace_id = $1', [workspace]);
    expect(stored.rows).toEqual([{ request_count: 1 }]);
  });
});
