import { describe, expect, it } from 'vitest';
import { authorizeToken, hashToken, isTokenHeader, requiredScope } from './tokenAuth.js';

/** A fake table that behaves like the single UPDATE ... RETURNING in resolveToken. */
function fakePool(tokens: Array<{ id: string; workspace: string; scopes: string[]; revoked: boolean; used: Date | null; hash: string; expiresAt: Date }>) {
  return {
    async query(sql: string, params: unknown[]) {
      expect(sql).toContain('expires_at > now()');
      const row = tokens.find((t) => t.hash === params[0] && !t.revoked && t.expiresAt.getTime() > Date.now());
      if (!row) return { rows: [] };
      row.used = new Date();
      return { rows: [{ id: row.id, workspace_id: row.workspace, scopes: row.scopes }] };
    },
  };
}

const make = (id: string, workspace: string, token: string, scopes: string[]) => ({
  id, workspace, scopes, revoked: false, used: null as Date | null, hash: hashToken(token),
  expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
});

describe('API token authorization', () => {
  it('only reads an aqc_ bearer header', () => {
    expect(isTokenHeader({ authorization: 'Bearer aqc_abc123' })).toBe('aqc_abc123');
    expect(isTokenHeader({ authorization: 'Bearer eyJhbGciOi' })).toBeNull();
    expect(isTokenHeader({})).toBeNull();
  });

  it('resolves to the token workspace and records last use', async () => {
    const t = make('t1', 'ws-a', 'aqc_one', ['companies:read']);
    const d = await authorizeToken(fakePool([t]), 'aqc_one', 'companies-page', {});
    expect(d.ok && d.identity.workspaceId).toBe('ws-a');
    expect(t.used).not.toBeNull();
  });

  it('refuses an unknown token and a revoked token immediately', async () => {
    const t = make('t1', 'ws-a', 'aqc_one', ['companies:read']);
    const pool = fakePool([t]);
    expect((await authorizeToken(pool, 'aqc_nope', 'companies-page', {})).ok).toBe(false);
    expect((await authorizeToken(pool, 'aqc_one', 'companies-page', {})).ok).toBe(true);
    t.revoked = true;
    const after = await authorizeToken(pool, 'aqc_one', 'companies-page', {});
    expect(!after.ok && after.result.status).toBe(401);
  });

  it('refuses an expired token even when it has not been revoked', async () => {
    const t = make('t-expired', 'ws-a', 'aqc_expired', ['companies:read']);
    t.expiresAt = new Date(Date.now() - 1000);
    const decision = await authorizeToken(fakePool([t]), 'aqc_expired', 'companies-page', {});
    expect(!decision.ok && decision.result.status).toBe(401);
  });

  it('cannot exceed its scopes', async () => {
    const t = make('t1', 'ws-a', 'aqc_one', ['companies:read']);
    const pool = fakePool([t]);
    const contacts = await authorizeToken(pool, 'aqc_one', 'contacts-page', {});
    expect(!contacts.ok && contacts.result.status).toBe(403);
    const propose = await authorizeToken(pool, 'aqc_one', 'assistant-propose', {});
    expect(!propose.ok && propose.result.status).toBe(403);
  });

  it('never reaches write, token, provider, settings or decision actions, whatever its scopes', async () => {
    const all = ['companies:read', 'contacts:read', 'opportunities:read', 'competitors:read', 'proposals:read', 'proposals:create', 'assistant:chat'];
    const t = make('t1', 'ws-a', 'aqc_one', all);
    const pool = fakePool([t]);
    for (const action of ['write', 'api-token-mint', 'api-token-revoke', 'api-tokens', 'assistant-provider-save',
      'assistant-provider-delete', 'assistant-settings-update', 'assistant-proposal-decide', 'assistant-proposal-apply']) {
      const d = await authorizeToken(pool, 'aqc_one', action, {});
      expect(d.ok, action).toBe(false);
    }
  });

  it('limits generic reads to allowed collections', () => {
    expect(requiredScope('query', { collection: 'companies' })).toBe('companies:read');
    expect(requiredScope('query', { collection: 'apiTokens' })).toBeNull();
    expect(requiredScope('get', { collection: 'users' })).toBeNull();
    expect(requiredScope('count', { collection: 'auditLogs' })).toBeNull();
    expect(requiredScope('query', { collection: 'constructor' })).toBeNull();
    expect(requiredScope('toString', {})).toBeNull();
  });
});
