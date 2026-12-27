import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The demo workspace can be read and never changed, whatever writes to it. The actions below write
 * their own statements, so the generic write path's refusal never reached them: a reviewer signed in
 * to the demo could mint an API token for it, decide a proposal or import a skill.
 */
integration('actions that write their own statements refuse the demo workspace', () => {
  const ws = `demo-readonly-${randomUUID().slice(0, 8)}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.users (id, email) values ($1, $2)', [ws, user.email]);
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email, is_demo) values ($1, $1, $2, true)', [ws, user.email]);
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = $1', [ws]);
    await pool.query('delete from crm.users where id = $1', [ws]);
  });

  it.each([
    ['minting an API token', async () => (await import('./assistant')).mintApiToken(user, { label: 'x', scopes: ['companies:read'] })],
    ['deciding a proposal', async () => (await import('./assistant')).decideProposal(user, { id: 'any', decision: 'approved' })],
    ['proposing through a token', async () => (await import('./assistant')).proposeViaToken(user, { tool: 'any' }, 'token')],
    ['reading a company website into a proposal', async () => (await import('./assistant')).enrichCompanyFromWebsite(user, { companyId: 'any' })],
    ['applying a proposal', async () => (await import('./proposalApply')).applyProposal(user, { id: 'any', ops: [{}] })],
    ['importing a skill', async () => (await import('./assistantSkills')).importSkill(user, { url: 'https://example.invalid/SKILL.md' })],
  ])('%s', async (_name, run) => {
    expect(await run()).toMatchObject({ status: 403, body: { code: 'DEMO_READ_ONLY' } });
  });
});
