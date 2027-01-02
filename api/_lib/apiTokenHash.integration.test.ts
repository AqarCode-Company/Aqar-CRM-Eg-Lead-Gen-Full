import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('API token hash uniqueness migration', () => {
  let pool: Pool | undefined;
  const suffix = randomUUID();
  const workspaceA = 'token-hash-a-' + suffix;
  const workspaceB = 'token-hash-b-' + suffix;
  const tokenHash = 'a'.repeat(64);

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl, max: 1 });
    await pool.query(
      'insert into crm.workspaces (id, owner_id) values ($1, $1), ($2, $2) on conflict (id) do nothing',
      [workspaceA, workspaceB],
    );
  });

  afterAll(async () => {
    await pool?.query('delete from crm.api_tokens where workspace_id = any($1::text[])', [[workspaceA, workspaceB]]);
    await pool?.query('delete from crm.workspaces where id = any($1::text[])', [[workspaceA, workspaceB]]);
    await pool?.end();
  });

  it('rejects the same token hash across different workspaces', async () => {
    const insert = `insert into crm.api_tokens
      (id, workspace_id, label, token_prefix, token_hash, scopes, expires_at, created_at)
      values ($1, $2, 'integration test', 'test-token', $3, array['companies:read'], now() + interval '1 day', now())`;

    await pool!.query(insert, [randomUUID(), workspaceA, tokenHash]);

    await expect(pool!.query(insert, [randomUUID(), workspaceB, tokenHash]))
      .rejects.toMatchObject({ code: '23505' });
  });
});
