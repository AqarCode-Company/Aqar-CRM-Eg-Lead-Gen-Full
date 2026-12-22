import { afterEach, describe, expect, it, vi } from 'vitest';
import { authenticateRequest, safeDbApiError } from './db.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('database API identity verification', () => {
  it('fails closed when Firebase reports an unverified email by default', async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        users: [{ localId: 'unverified-user', email: 'pending@example.com', emailVerified: false }],
      }),
    }));

    const result = await authenticateRequest({
      authorization: 'Bearer db-security-unverified-default',
    });

    expect(result).toMatchObject({
      status: 403,
      body: { error: 'Verify your email address to continue.' },
    });
  });

  it('does not let an explicit false option bypass verified-email enforcement', async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        users: [{ localId: 'unverified-user-2', email: 'pending2@example.com', emailVerified: false }],
      }),
    }));

    const result = await authenticateRequest(
      { authorization: 'Bearer db-security-unverified-explicit-false' },
      { requireVerifiedEmail: false },
    );

    expect(result).toMatchObject({ status: 403 });
  });

  it('allows a verified Firebase identity', async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'test-api-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        users: [{ localId: 'verified-user', email: 'verified@example.com', emailVerified: true }],
      }),
    }));

    const result = await authenticateRequest({
      authorization: 'Bearer db-security-verified',
    });

    expect(result).toMatchObject({
      uid: 'verified-user',
      email: 'verified@example.com',
      emailVerified: true,
    });
  });
});

describe('safe database API errors', () => {
  it('never returns internal provider or SQL details to the client', () => {
    const error = new Error('password authentication failed for user db_admin; secret=private');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = safeDbApiError('query', error);

    expect(result).toEqual({
      status: 500,
      body: { code: 'unexpected', error: 'An unexpected error occurred. Please try again later.' },
    });
    expect(JSON.stringify(result.body)).not.toContain('db_admin');
    expect(JSON.stringify(result.body)).not.toContain('private');
    expect(log).toHaveBeenCalledWith('db api error', 'query', error);
  });

  it('keeps the failing row out of the log while keeping what names the constraint', () => {
    // This is what PostgreSQL actually sends for a unique violation: the column name is the useful
    // part and the value is somebody's email address.
    const error = Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), {
      code: '23505',
      severity: 'ERROR',
      schema: 'crm',
      table: 'users',
      constraint: 'users_email_key',
      detail: 'Key (email)=(owner@example.com) already exists.',
      hint: 'A row with (owner@example.com) is already present.',
      internalQuery: "insert into crm.users (email) values ('owner@example.com')",
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    safeDbApiError('write', error);
    const line = String(log.mock.calls[0]?.[0] ?? '');

    // What names the failure stays.
    expect(line).toContain('23505');
    expect(line).toContain('users_email_key');
    expect(line).toContain('email');
    // The value does not, in any of the fields that could carry it.
    expect(line).not.toContain('owner@example.com');
    expect(line).not.toContain('internalQuery');
  });

  it('writes the database fields to the log, and only there', () => {
    const error = Object.assign(new Error('duplicate key value violates unique constraint "companies_pkey"'), {
      code: '23505',
      severity: 'ERROR',
      schema: 'crm',
      table: 'companies',
      constraint: 'companies_pkey',
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = safeDbApiError('write', error);
    const line = String(log.mock.calls[0]?.[0] ?? '');

    expect(line).toContain('db api error write');
    expect(line).toContain('23505');
    expect(line).toContain('crm');
    expect(line).toContain('companies');
    expect(line).toContain('companies_pkey');
    // The sentence the owner sees stays generic, and keeps none of those fields.
    expect(JSON.stringify(result.body)).not.toContain('23505');
    expect(JSON.stringify(result.body)).not.toContain('companies_pkey');
  });
});
