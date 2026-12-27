import { afterEach, describe, expect, it, vi } from 'vitest';

const dbQuery = vi.hoisted(() => vi.fn());
const dbClientQuery = vi.hoisted(() => vi.fn());

vi.mock('pg', () => ({
  Pool: class MockPool {
    query = dbQuery;
    // db.ts registers a pool error handler at startup; the mock must accept it.
    on() {
      return this;
    }
    async connect() {
      return { query: dbClientQuery, release() {} };
    }
    async end() {}
  },
}));

import { closeDbPool, handleDbAction } from './db.js';

afterEach(async () => {
  await closeDbPool();
  dbQuery.mockReset();
  dbClientQuery.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('database API workspace identity', () => {
  it('scopes a read to the verified Firebase principal, ignoring client workspace fields', async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
    // The pool is mocked, so the connection string only has to be present, never dialed.
    vi.stubEnv('DATABASE_URL', 'postgresql://mock:mock@127.0.0.1:5432/mock');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          users: [
            {
              localId: 'verified-workspace-owner',
              email: 'owner@example.invalid',
              emailVerified: true,
            },
          ],
        }),
      }),
    );
    dbQuery.mockResolvedValue({ rows: [] });

    const result = await handleDbAction(
      'get',
      {
        collection: 'companies',
        id: 'company-from-request',
        workspace_id: 'attacker-workspace',
        workspaceId: 'attacker-workspace',
        ownerId: 'attacker-workspace',
      },
      {
        authorization: 'Bearer firebase-workspace-identity-test',
        'x-workspace-id': 'attacker-workspace',
      },
    );

    expect(result.status).toBe(200);
    expect(dbQuery).toHaveBeenCalledOnce();
    expect(dbQuery.mock.calls[0]?.[0]).toContain('t.workspace_id = $1');
    expect(dbQuery.mock.calls[0]?.[1]).toEqual([
      'verified-workspace-owner',
      'company-from-request',
    ]);
  });
});


function stubVerifiedIdentity(idToken: string) {
  vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
  // The pg pool is mocked, so this connection string is never dialed.
  vi.stubEnv('DATABASE_URL', 'postgresql://mock:mock@127.0.0.1:5432/mock');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        users: [
          {
            localId: 'verified-workspace-owner',
            email: 'owner@example.invalid',
            emailVerified: true,
          },
        ],
      }),
    }),
  );
  return { authorization: `Bearer ${idToken}` };
}

function stubCompanyWriteQueries() {
  dbClientQuery.mockImplementation(async (sql: string) => {
    if (/^(begin|commit|rollback)$/i.test(sql.trim())) return { rows: [] };
    if (sql.startsWith('with ensured_user')) return { rows: [] };
    if (sql.includes('select is_demo from crm.workspaces')) {
      return { rows: [{ is_demo: false }] };
    }
    if (sql.includes('information_schema.columns')) {
      return {
        rows: ['id', 'workspace_id', 'name'].map((column_name) => ({ column_name })),
      };
    }
    if (sql.startsWith('select * from crm.companies')) return { rows: [] };
    if (sql.startsWith('insert into crm.companies')) {
      return { rows: [{ id: 'company-identity-test' }], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in identity test: ${sql}`);
  });
}

describe('the list of addresses the API answers', () => {
  const read = (token: string) => handleDbAction('get', { collection: 'companies', id: 'c-1' }, stubVerifiedIdentity(token));

  it('refuses a verified account that is not listed, before any query', async () => {
    vi.stubEnv('ALLOWED_EMAILS', 'someone@example.invalid');
    const result = await read('allow-list-refused');
    expect(result.status).toBe(403);
    expect(dbQuery).not.toHaveBeenCalled();
  });

  it('accepts a listed account, whatever the case and spacing', async () => {
    vi.stubEnv('ALLOWED_EMAILS', 'someone@example.invalid, Owner@Example.invalid ');
    dbQuery.mockResolvedValue({ rows: [] });
    expect((await read('allow-list-accepted')).status).toBe(200);
  });
});

describe('database API write workspace identity', () => {
  it('writes a company under the verified Firebase principal', async () => {
    stubCompanyWriteQueries();

    const result = await handleDbAction(
      'write',
      {
        ops: [
          {
            op: 'set',
            collection: 'companies',
            id: 'company-identity-test',
            data: { name: 'Aqar property group' },
          },
        ],
      },
      stubVerifiedIdentity('firebase-write-identity-test'),
    );

    expect(result.status).toBe(200);
    const insert = dbClientQuery.mock.calls.find(([sql]) =>
      String(sql).startsWith('insert into crm.companies'),
    );
    expect(insert?.[0]).toContain('workspace_id');
    expect(insert?.[1]).toEqual([
      'company-identity-test',
      'verified-workspace-owner',
      'Aqar property group',
    ]);
  });

  it('rejects a client-supplied workspace override before any business row is written', async () => {
    stubCompanyWriteQueries();

    const result = await handleDbAction(
      'write',
      {
        ops: [
          {
            op: 'set',
            collection: 'companies',
            id: 'company-identity-test',
            data: { name: 'Attacker-controlled record', workspaceId: 'attacker-workspace' },
          },
        ],
      },
      stubVerifiedIdentity('firebase-forged-write-identity-test'),
    );

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('IMMUTABLE_OWNERSHIP_FIELD');
    expect(
      dbClientQuery.mock.calls.some(([sql]) => String(sql).startsWith('insert into crm.companies')),
    ).toBe(false);
  });
});
