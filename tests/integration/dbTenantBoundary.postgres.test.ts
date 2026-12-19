import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { executeWriteOps, type AuthUser } from '../../api/_lib/db.js';

const databaseUrl = process.env.TENANT_BOUNDARY_TEST_DATABASE_URL;
const enabled = Boolean(databaseUrl);
let pool: Pool | undefined;

const workspaceA: AuthUser = { uid: 'tenant-a', email: 'a@example.test', emailVerified: true };
const workspaceB: AuthUser = { uid: 'tenant-b', email: 'b@example.test', emailVerified: true };

async function withTransaction(run: (client: PoolClient) => Promise<void>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await run(client);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
  }
}

describe.skipIf(!enabled)('generic write tenant boundaries (PostgreSQL)', () => {
  beforeAll(async () => {
    if (!databaseUrl) return;
    const parsed = new URL(databaseUrl);
    const databaseName = parsed.pathname.slice(1).split('?')[0];
    if (!['localhost', '127.0.0.1', 'postgres'].includes(parsed.hostname) || !databaseName.endsWith('_test')) {
      throw new Error('TENANT_BOUNDARY_TEST_DATABASE_URL must target a disposable local PostgreSQL database whose name ends with _test.');
    }
    pool = new Pool({ connectionString: databaseUrl, max: 2 });
    await pool.query('drop schema if exists crm cascade');
    await pool.query('create schema crm');
    await pool.query(
      'create table crm.users (id text primary key, email text, last_seen_at timestamptz);' +
      'create table crm.workspaces (id text primary key, owner_id text not null, owner_email text, is_demo boolean not null default false);' +
      'create table crm.companies (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null);',
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('drop schema if exists crm cascade');
      await pool.end();
      pool = undefined;
    }
  });

  it.each(['workspaceId', 'workspace_id', 'ownerId', 'owner_id'])('rejects update attempts using %s and preserves the stored owner', async (field) => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['company-a', workspaceA.uid, 'Original A']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'company-a', data: { name: 'Tampered', [field]: workspaceB.uid },
      }])).rejects.toMatchObject({ status: 400, code: 'IMMUTABLE_OWNERSHIP_FIELD' });
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['company-a']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'Original A' });
    });
  });

  it('refuses generic deletion of ID-scoped users and workspaces', async () => {
    await withTransaction(async (client) => {
      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'workspaces', id: workspaceA.uid,
      }]).catch((error) => {
        expect(error).toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      });
      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'users', id: workspaceA.uid,
      }]).catch((error) => {
        expect(error).toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      });
      const workspace = await client.query('select id from crm.workspaces where id = $1', [workspaceA.uid]);
      const user = await client.query('select id from crm.users where id = $1', [workspaceA.uid]);
      expect(workspace.rowCount).toBe(1);
      expect(user.rowCount).toBe(1);
    });
  });

  it('does not let a demo workspace disable its server-controlled read-only flag', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, true)', [workspaceA.uid]);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'workspaces', id: workspaceA.uid,
        data: { ownerId: workspaceA.uid, isDemo: false },
      }])).rejects.toMatchObject({ status: 400, code: 'IMMUTABLE_WORKSPACE_FLAG' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'workspaces', id: workspaceA.uid,
      }])).rejects.toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      const stored = await client.query('select is_demo from crm.workspaces where id = $1', [workspaceA.uid]);
      expect(stored.rows[0]).toEqual({ is_demo: true });
    });
  });

  it('refuses generic writes to another user or workspace ID', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.users (id, email) values ($1, $2)', [workspaceB.uid, 'b@example.test']);
      await client.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [workspaceB.uid, 'b@example.test']);

      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'workspaces', id: workspaceB.uid,
        data: { ownerId: workspaceA.uid, ownerEmail: 'hijacked@example.test' },
      }])).rejects.toMatchObject({ status: 403, code: 'WORKSPACE_ACCESS_DENIED' });

      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'users', id: workspaceB.uid,
        data: { email: 'hijacked@example.test' },
      }])).rejects.toMatchObject({ status: 403, code: 'WORKSPACE_ACCESS_DENIED' });

      const storedWorkspace = await client.query('select owner_id, owner_email from crm.workspaces where id = $1', [workspaceB.uid]);
      const storedUser = await client.query('select email from crm.users where id = $1', [workspaceB.uid]);
      expect(storedWorkspace.rows[0]).toEqual({ owner_id: workspaceB.uid, owner_email: 'b@example.test' });
      expect(storedUser.rows[0]).toEqual({ email: 'b@example.test' });
    });
  });

  it('refuses a cross-workspace set collision without changing the original row', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)', [workspaceA.uid, workspaceB.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['shared-id', workspaceA.uid, 'Owned by A']);
      await expect(executeWriteOps(client, workspaceB, [{
        op: 'set', collection: 'companies', id: 'shared-id', data: { name: 'Attempted takeover' },
      }])).rejects.toMatchObject({ status: 409, code: 'WORKSPACE_CONFLICT' });
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['shared-id']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'Owned by A' });
    });
  });

  it('still permits an upsert when the existing row belongs to the same workspace', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['same-tenant-id', workspaceA.uid, 'Before']);
      // Legacy clients echo ownerId; the API accepts the matching identity
      // but does not persist caller-supplied ownership columns.
      await executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'same-tenant-id',
        data: { name: 'Updated', ownerId: workspaceA.uid },
      }]);
      await executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'same-tenant-id',
        data: { name: 'After', ownerId: workspaceA.uid },
      }]);
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['same-tenant-id']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'After' });
    });
  });
});