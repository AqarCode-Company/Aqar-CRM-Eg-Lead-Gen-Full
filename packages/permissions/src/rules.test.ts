import { describe, expect, it } from 'vitest';
import {
  AUTH_FAILURE,
  FOREIGN_WORKSPACE_CONFLICT,
  authenticationFailure,
  demoFlagWriteRefusal,
  demoWorkspaceWriteRefusal,
  ownershipWriteRefusal,
  selfScopedDeleteRefusal,
  selfScopedRecordRefusal,
  unverifiedEmailRefusal,
} from './index';

/**
 * The rules are only worth having if they say what the executor does. These cases pin the four
 * identity answers and the five write refusals, including the exemptions - a demo workspace that
 * may still write its own row, and an ownership field that may echo the verified workspace - because
 * an exemption is the half of a rule that gets dropped by accident.
 */

describe('the identity boundary answers', () => {
  it('keeps the four statuses distinct, because a client acts differently on each', () => {
    expect(authenticationFailure('missingCredentials')).toEqual({
      status: 401,
      body: { error: 'Authentication required.' },
    });
    expect(authenticationFailure('invalidSession')).toEqual({
      status: 401,
      body: { error: 'Invalid or expired session.' },
    });
    expect(authenticationFailure('unverifiedEmail')).toEqual({
      status: 403,
      body: { error: 'Verify your email address to continue.' },
    });
    expect(authenticationFailure('unavailable')).toEqual({
      status: 503,
      body: { error: 'Authentication service is temporarily unavailable.' },
    });
    const statuses = Object.values(AUTH_FAILURE).map((failure) => failure.status);
    expect(new Set(statuses).size).toBe(3);
  });

  it('refuses an unverified email and lets a verified one through', () => {
    expect(unverifiedEmailRefusal(false)?.status).toBe(403);
    expect(unverifiedEmailRefusal(true)).toBeNull();
  });
});

describe('the demo workspace', () => {
  it('refuses a business write', () => {
    const refusal = demoWorkspaceWriteRefusal({ isDemo: true, table: 'companies' });
    expect(refusal).toEqual({
      status: 403,
      code: 'DEMO_READ_ONLY',
      message: 'This is a demo workspace: it can be read but not changed.',
    });
  });

  it('lets the workspace write its own row, or the app cannot boot', () => {
    expect(demoWorkspaceWriteRefusal({ isDemo: true, table: 'workspaces' })).toBeNull();
  });

  it('says nothing about a workspace that is not a demo', () => {
    expect(demoWorkspaceWriteRefusal({ isDemo: false, table: 'companies' })).toBeNull();
  });

  it('is decided by the resolved table, not the collection name a caller sent', () => {
    // `workspaces` is the exemption; a collection that merely sounds like it is not.
    expect(demoWorkspaceWriteRefusal({ isDemo: true, table: 'workspace_settings' })?.code).toBe(
      'DEMO_READ_ONLY',
    );
  });
});

describe('the demo flag', () => {
  it('refuses a change in either direction', () => {
    expect(
      demoFlagWriteRefusal({ table: 'workspaces', column: 'is_demo', requested: false, current: true })
        ?.code,
    ).toBe('IMMUTABLE_WORKSPACE_FLAG');
    expect(
      demoFlagWriteRefusal({ table: 'workspaces', column: 'is_demo', requested: true, current: false })
        ?.code,
    ).toBe('IMMUTABLE_WORKSPACE_FLAG');
  });

  it('accepts the current value echoed back on boot', () => {
    expect(
      demoFlagWriteRefusal({ table: 'workspaces', column: 'is_demo', requested: true, current: true }),
    ).toBeNull();
  });

  it('is not the rule for any other column or table', () => {
    expect(
      demoFlagWriteRefusal({ table: 'workspaces', column: 'locale', requested: 'en', current: true }),
    ).toBeNull();
    expect(
      demoFlagWriteRefusal({ table: 'companies', column: 'is_demo', requested: false, current: true }),
    ).toBeNull();
  });
});

describe('the tenant-boundary fields', () => {
  it('refuses a workspace that is not the verified one', () => {
    expect(
      ownershipWriteRefusal({ column: 'workspace_id', requested: 'other', verifiedWorkspaceId: 'me' })
        ?.code,
    ).toBe('IMMUTABLE_OWNERSHIP_FIELD');
    expect(
      ownershipWriteRefusal({ column: 'owner_id', requested: null, verifiedWorkspaceId: 'me' })?.code,
    ).toBe('IMMUTABLE_OWNERSHIP_FIELD');
  });

  it('accepts the verified workspace echoed back, which is then dropped from the assignment', () => {
    expect(
      ownershipWriteRefusal({ column: 'workspace_id', requested: 'me', verifiedWorkspaceId: 'me' }),
    ).toBeNull();
  });

  it('is not the rule for an ordinary column', () => {
    expect(
      ownershipWriteRefusal({ column: 'name_ar', requested: 'other', verifiedWorkspaceId: 'me' }),
    ).toBeNull();
  });
});

describe('the self-only records', () => {
  it('refuses another principal’s id and accepts the caller’s own', () => {
    expect(
      selfScopedRecordRefusal({ scope: 'id', id: 'someone-else', verifiedWorkspaceId: 'me' })?.code,
    ).toBe('WORKSPACE_ACCESS_DENIED');
    expect(selfScopedRecordRefusal({ scope: 'id', id: 'me', verifiedWorkspaceId: 'me' })).toBeNull();
  });

  it('does not apply to a workspace-scoped collection', () => {
    expect(
      selfScopedRecordRefusal({ scope: 'workspace_id', id: 'someone-else', verifiedWorkspaceId: 'me' }),
    ).toBeNull();
  });

  it('has no generic delete at all', () => {
    expect(selfScopedDeleteRefusal('id')?.code).toBe('ID_SCOPED_DELETE_FORBIDDEN');
    expect(selfScopedDeleteRefusal('workspace_id')).toBeNull();
  });
});

describe('a foreign row on the same id', () => {
  it('is a conflict, not an update', () => {
    expect(FOREIGN_WORKSPACE_CONFLICT.status).toBe(409);
    expect(FOREIGN_WORKSPACE_CONFLICT.code).toBe('WORKSPACE_CONFLICT');
  });
});
