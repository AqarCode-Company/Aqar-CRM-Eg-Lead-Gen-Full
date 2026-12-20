import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbPool, getDbPool, type AuthUser } from './db.js';
import { sealSecret } from './secretBox.js';

vi.mock('./socialGraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./socialGraph.js')>();
  return {
    ...actual,
    adsRequested: () => true,
    campaignInsights: async () => ({
      ok: true,
      status: 200,
      data: { data: [
        { campaign_id: 'legacy-campaign', campaign_name: 'Foreign campaign', spend: '12.34', impressions: '100', clicks: '5', actions: [] },
        { campaign_id: 'owned-campaign', campaign_name: 'Owned campaign', spend: '4.50', impressions: '40', clicks: '2', actions: [] },
      ] },
    }),
  };
});

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('social analytics upsert workspace boundaries (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `analytics-owner-${run}`;
  const foreignWorkspace = `analytics-foreign-${run}`;
  const accountId = `analytics-account-${run}`;
  const user = { uid: workspace, email: null, emailVerified: true } as AuthUser;
  let pool: ReturnType<typeof getDbPool>;
  let social: typeof import('./socialInbox');

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    pool = getDbPool();
    social = await import('./socialInbox');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [workspace, `${workspace}@example.invalid`, foreignWorkspace, `${foreignWorkspace}@example.invalid`],
    );
    await pool.query(
      `insert into crm.social_accounts (id, workspace_id, platform, external_id, display_name, status, token_ciphertext, scopes)
       values ($1,$2,'facebook_page',$3,'Analytics test','connected',$4,array['read_insights'])`,
      [accountId, workspace, `external-${run}`, sealSecret('fixture-token')],
    );
    await pool.query(
      `insert into crm.social_metrics (id, workspace_id, account_id, day, impressions, reach, engagements, profile_visits, raw)
       values ($1,$2,$3,'2026-12-01',7,6,5,4,'{"fixture":"foreign"}'::jsonb)`,
      [randomUUID(), foreignWorkspace, accountId],
    );
    await pool.query(
      `insert into crm.social_ad_reads
         (id, workspace_id, account_id, campaign_external_id, name, spend_minor, currency, impressions, clicks, period_start, period_end)
       values ($1,$2,$3,'legacy-campaign','Foreign campaign',777,'EGP',70,7,'2026-12-01','2026-12-31')`,
      [randomUUID(), foreignWorkspace, accountId],
    );
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1)', [[workspace, foreignWorkspace]]);
    await closeDbPool();
    vi.unstubAllEnvs();
  });

  it('does not overwrite foreign daily metrics while inserting an unclaimed day', async () => {
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({
      data: [
        { name: 'page_impressions', values: [
          { value: 999, end_time: '2026-12-01T00:00:00+0000' },
          { value: 40, end_time: '2026-12-02T00:00:00+0000' },
        ] },
        { name: 'page_engaged_users', values: [
          { value: 30, end_time: '2026-12-02T00:00:00+0000' },
        ] },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    const result = await social.syncMetrics(user, { accountId, month: '2026-12' }, fetcher);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ days: 1 });

    const foreign = await pool.query(
      `select workspace_id, impressions, reach, engagements, profile_visits, raw
         from crm.social_metrics where account_id = $1 and day = '2026-12-01'`,
      [accountId],
    );
    expect(foreign.rows).toEqual([{
      workspace_id: foreignWorkspace, impressions: 7, reach: 6, engagements: 5, profile_visits: 4, raw: { fixture: 'foreign' },
    }]);
    const owned = await pool.query(
      `select workspace_id, impressions from crm.social_metrics where account_id = $1 and day = '2026-12-02'`,
      [accountId],
    );
    expect(owned.rows).toEqual([{ workspace_id: workspace, impressions: 40 }]);
  });

  it('does not overwrite foreign campaign reads during an ads sync', async () => {
    // Meta ad account ids are numeric; the handler refuses anything that could alter the Graph path.
    const result = await social.syncAds(user, { accountId, adAccountId: 'act_1234567890', month: '2026-12' });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ campaigns: 1 });

    const foreign = await pool.query(
      `select workspace_id, name, spend_minor, impressions, clicks
         from crm.social_ad_reads where account_id = $1 and campaign_external_id = 'legacy-campaign'`,
      [accountId],
    );
    expect(foreign.rows).toEqual([{
      workspace_id: foreignWorkspace, name: 'Foreign campaign', spend_minor: '777', impressions: '70', clicks: '7',
    }]);
    const owned = await pool.query(
      `select workspace_id, name, spend_minor from crm.social_ad_reads
        where account_id = $1 and campaign_external_id = 'owned-campaign'`,
      [accountId],
    );
    expect(owned.rows).toEqual([{ workspace_id: workspace, name: 'Owned campaign', spend_minor: '450' }]);
  });
});
