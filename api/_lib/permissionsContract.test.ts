import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  authenticationFailure,
  demoWorkspaceWriteRefusal,
  ownershipWriteRefusal,
} from '@aqar/permissions';

/**
 * The executor's refusals, held to the shared rule set.
 *
 * `@aqar/permissions` states the statuses and codes the API returns, and the screens translate
 * those codes. The API does not import the package at runtime: it is deployed through Vercel's
 * Node builder, and a workspace-package import in `api/_lib` is a build change nobody has verified
 * there. So the two are kept in step the way this repository keeps its other duplicated inventories
 * in step - by a test that fails when they disagree.
 *
 * Each case drives the real handler with the real refusal path and compares the answer with the
 * package's rule. Changing a literal in either place turns this red.
 */

const dbQuery = vi.hoisted(() => vi.fn());
const dbClientQuery = vi.hoisted(() => vi.fn());

vi.mock('pg', () => ({
  Pool: class MockPool {
    query = dbQuery;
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

const VERIFIED_UID = 'verified-workspace-owner';

function stubVerifiedIdentity(idToken: string, emailVerified = true) {
  vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
  vi.stubEnv('DATABASE_URL', 'postgresql://mock:mock@127.0.0.1:5432/mock');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        users: [{ localId: VERIFIED_UID, email: 'owner@example.invalid', emailVerified }],
      }),
    }),
  );
  return { authorization: `Bearer ${idToken}` };
}

/** The queries one company write makes, with the workspace flag the case under test needs. */
function stubCompanyWriteQueries(isDemo: boolean) {
  dbClientQuery.mockImplementation(async (sql: string) => {
    if (/^(begin|commit|rollback)$/i.test(sql.trim())) return { rows: [] };
    if (sql.startsWith('with ensured_user')) return { rows: [] };
    if (sql.includes('select is_demo from crm.workspaces')) return { rows: [{ is_demo: isDemo }] };
    if (sql.includes('information_schema.columns')) {
      return { rows: ['id', 'workspace_id', 'name'].map((column_name) => ({ column_name })) };
    }
    if (sql.startsWith('select * from crm.companies')) return { rows: [] };
    if (sql.startsWith('insert into crm.companies')) {
      return { rows: [{ id: 'company-contract-test' }], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in the permissions contract test: ${sql}`);
  });
}

const companyWrite = (data: Record<string, unknown>) => ({
  ops: [{ op: 'set', collection: 'companies', id: 'company-contract-test', data }],
});

describe('the API and the shared permission rules', () => {
  it('answers a request with no credential the way the rule set says', async () => {
    const result = await handleDbAction('write', companyWrite({ name: 'Aqar' }), {});
    const rule = authenticationFailure('missingCredentials');

    expect(result.status).toBe(rule.status);
    expect(result.body).toEqual(rule.body);
  });

  it('answers an unverified email the way the rule set says', async () => {
    const result = await handleDbAction(
      'write',
      companyWrite({ name: 'Aqar' }),
      stubVerifiedIdentity('firebase-unverified-email', false),
    );
    const rule = authenticationFailure('unverifiedEmail');

    expect(result.status).toBe(rule.status);
    expect(result.body).toEqual(rule.body);
  });

  it('refuses a write into a demo workspace with the rule set’s code', async () => {
    stubCompanyWriteQueries(true);

    const result = await handleDbAction(
      'write',
      companyWrite({ name: 'Aqar' }),
      stubVerifiedIdentity('firebase-demo-workspace'),
    );
    const rule = demoWorkspaceWriteRefusal({ isDemo: true, table: 'companies' });

    expect(rule).not.toBeNull();
    expect(result.status).toBe(rule?.status);
    expect((result.body as { code?: string }).code).toBe(rule?.code);
    expect((result.body as { error?: string }).error).toBe(rule?.message);
    // The refusal happens before any business row is written.
    expect(
      dbClientQuery.mock.calls.some(([sql]) => String(sql).startsWith('insert into crm.companies')),
    ).toBe(false);
  });

  it('refuses a client-supplied workspace with the rule set’s code', async () => {
    stubCompanyWriteQueries(false);

    const result = await handleDbAction(
      'write',
      companyWrite({ name: 'Attacker-controlled record', workspaceId: 'attacker-workspace' }),
      stubVerifiedIdentity('firebase-forged-workspace'),
    );
    const rule = ownershipWriteRefusal({
      column: 'workspace_id',
      requested: 'attacker-workspace',
      verifiedWorkspaceId: VERIFIED_UID,
    });

    expect(rule).not.toBeNull();
    expect(result.status).toBe(rule?.status);
    expect((result.body as { code?: string }).code).toBe(rule?.code);
    expect((result.body as { error?: string }).error).toBe(rule?.message);
  });
});
