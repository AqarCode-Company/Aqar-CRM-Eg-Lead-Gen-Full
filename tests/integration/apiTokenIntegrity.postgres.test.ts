import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('API token and rate-limit integrity (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `integrity-${run}`;
  let pool: ReturnType<typeof import('../../api/_lib/db').getDbPool>;

  const insertToken = (id: string, hash: string) =>
    pool.query(
      `insert into crm.api_tokens (id, workspace_id, label, token_prefix, token_hash, scopes)
       values ($1, $2, 'test', 'aqc_test', $3, array['companies:read'])`,
      [id, workspace, hash],
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('../../api/_lib/db');
    pool = db.getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [
      workspace,
      `${workspace}@example.invalid`,
    ]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = $1', [workspace]);
      const db = await import('../../api/_lib/db');
      await db.closeDbPool();
    }
  });

  it('refuses two tokens with the same hash', async () => {
    const hash = `hash-${run}`;
    await insertToken(`${workspace}-t1`, hash);
    await expect(insertToken(`${workspace}-t2`, hash)).rejects.toMatchObject({ code: '23505' });
  });

  it('persists a non-null expiry for every API token', async () => {
    const result = await pool.query(
      `select expires_at, created_at from crm.api_tokens where workspace_id = $1 order by created_at desc limit 1`,
      [workspace],
    );
    expect(result.rows[0]?.expires_at).toBeInstanceOf(Date);
    expect(result.rows[0].expires_at.getTime()).toBeGreaterThan(result.rows[0].created_at.getTime());
  });

  it('refuses a rate-limit row for a workspace that does not exist', async () => {
    await expect(
      pool.query(
        `insert into crm.api_rate_limits (workspace_id, action, window_started_at, request_count)
         values ($1, 'email-send', now(), 1)`,
        [`${workspace}-missing`],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
