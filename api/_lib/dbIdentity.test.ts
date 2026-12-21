import { afterEach, describe, expect, it, vi } from 'vitest';

const dbQuery = vi.hoisted(() => vi.fn());

vi.mock('pg', () => ({
  Pool: class MockPool {
    query = dbQuery;
    // db.ts registers a pool error handler at startup; the mock must accept it.
    on() {
      return this;
    }
    async end() {}
  },
}));

import { closeDbPool, handleDbAction } from './db.js';

afterEach(async () => {
  await closeDbPool();
  dbQuery.mockReset();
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
