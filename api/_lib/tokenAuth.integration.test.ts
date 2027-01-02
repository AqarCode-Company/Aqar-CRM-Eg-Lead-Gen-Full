import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

// Two real workspaces, a company in each, and a token per workspace, against a real database.
// Everything created here carries a tokentest- id and is deleted afterwards.
integration('API tokens against PostgreSQL', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `tokentest-a-${run}`;
  const wsB = `tokentest-b-${run}`;
  let handle: typeof import('./db').handleDbAction;
  let mint: typeof import('./assistant').mintApiToken;
  let revoke: typeof import('./assistant').revokeApiToken;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let tokenA = '';
  let tokenAId = '';
  let tokenB = '';
  let tokenBId = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    const assistant = await import('./assistant');
    handle = db.handleDbAction;
    mint = assistant.mintApiToken;
    revoke = assistant.revokeApiToken;
    pool = db.getDbPool();
    for (const ws of [wsA, wsB]) {
      await pool.query(`insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)`, [ws, `${ws}@example.invalid`]);
      await pool.query(`insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id) values ($1, $2, $3, $4, $4)`, [`${ws}-co`, ws, `شركة ${ws}`, "tokentest"]);
    }
    const a = await mint({ uid: wsA, email: null, emailVerified: true }, { label: 'A', scopes: ['companies:read', 'proposals:create', 'proposals:read'] });
    const b = await mint({ uid: wsB, email: null, emailVerified: true }, { label: 'B', scopes: ['companies:read'] });
    tokenA = (a.body as { token: string }).token;
    tokenAId = (a.body as { id: string }).id;
    expect(new Date((a.body as { expiresAt: string }).expiresAt).getTime()).toBeGreaterThan(Date.now() + 89 * 24 * 60 * 60 * 1000);
    tokenB = (b.body as { token: string }).token;
    tokenBId = (b.body as { id: string }).id;
  });

  afterAll(async () => {
    await pool.query(`delete from crm.assistant_proposals where workspace_id = any($1)`, [[wsA, wsB]]);
    await pool.query(`delete from crm.companies where workspace_id = any($1)`, [[wsA, wsB]]);
    await pool.query(`delete from crm.api_tokens where workspace_id = any($1)`, [[wsA, wsB]]);
    await pool.query(`delete from crm.workspaces where id = any($1)`, [[wsA, wsB]]);
    await pool.end();
  });

  const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
  const rows = (r: { body: unknown }) => ((r.body as { docs?: Array<{ id: string }> }).docs ?? []);

  it('a token reads only its own workspace', async () => {
    const a = await handle('query', { collection: 'companies', limit: 50 }, bearer(tokenA));
    const b = await handle('query', { collection: 'companies', limit: 50 }, bearer(tokenB));
    expect(a.status).toBe(200);
    expect(rows(a).map((r) => r.id)).toEqual([`${wsA}-co`]);
    expect(rows(b).map((r) => r.id)).toEqual([`${wsB}-co`]);
    const cross = await handle('get', { collection: 'companies', id: `${wsA}-co` }, bearer(tokenB));
    expect((cross.body as { doc: unknown }).doc).toBeNull();
    const own = await handle('get', { collection: 'companies', id: `${wsA}-co` }, bearer(tokenA));
    expect((own.body as { doc: unknown }).doc).not.toBeNull();
  });

  it('records last use, submits a proposal as proposed, and cannot reach token management', async () => {
    const prop = await handle('assistant-propose', { tool: 'create_company', arguments: { nameAr: 'فندق الاختبار' } }, bearer(tokenA));
    expect(prop.status).toBe(200);
    expect((prop.body as { status: string }).status).toBe('proposed');
    const used = await pool.query(`select last_used_at from crm.api_tokens where id = $1`, [tokenAId]);
    expect(used.rows[0].last_used_at).not.toBeNull();
    const mgmt = await handle('api-token-mint', { label: 'x', scopes: ['companies:read'] }, bearer(tokenA));
    expect(mgmt.status).toBe(403);
    const companies = await pool.query(`select count(*)::int as n from crm.companies where workspace_id = $1`, [wsA]);
    expect(companies.rows[0].n).toBe(1); // the proposal wrote nothing to the business table
  });

  it('an expired token stops working even when it has not been revoked', async () => {
    await pool.query(`update crm.api_tokens set expires_at = now() - interval '1 second' where id = $1`, [tokenBId]);
    expect((await handle('query', { collection: 'companies' }, bearer(tokenB))).status).toBe(401);
  });

  it('a revoked token stops working on the next request', async () => {
    expect((await handle('query', { collection: 'companies' }, bearer(tokenA))).status).toBe(200);
    await revoke({ uid: wsA, email: null, emailVerified: true }, { id: tokenAId });
    expect((await handle('query', { collection: 'companies' }, bearer(tokenA))).status).toBe(401);
  });
});
