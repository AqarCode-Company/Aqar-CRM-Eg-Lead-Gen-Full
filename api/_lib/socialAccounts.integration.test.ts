import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbPool, getDbPool, type AuthUser } from './db.js';
import { listSocialAccounts } from './socialAccounts.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('social account summary workspace boundaries (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `account-summary-owner-${run}`;
  const foreignWorkspace = `account-summary-foreign-${run}`;
  const accountId = `account-summary-${run}`;
  const companyId = `foreign-company-${run}`;
  const calendarId = `foreign-calendar-${run}`;
  const postId = `foreign-post-${run}`;
  const replyId = `foreign-reply-${run}`;
  const user = { uid: workspace, email: null, emailVerified: true } as AuthUser;
  let pool: ReturnType<typeof getDbPool>;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    pool = getDbPool();
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [workspace, `${workspace}@example.invalid`, foreignWorkspace, `${foreignWorkspace}@example.invalid`],
    );
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id)
       values ($1,$2,'بيانات شركة أجنبية','t','t')`,
      [companyId, foreignWorkspace],
    );
    await pool.query(
      `insert into crm.social_accounts (id, workspace_id, company_id, platform, external_id, display_name, status)
       values ($1,$2,$3,'facebook_page',$4,'Owner account','connected')`,
      [accountId, workspace, companyId, `external-${run}`],
    );

    // Simulate historical rows written before the workspace-qualified social calendar/post FKs.
    await pool.query('alter table crm.social_calendars drop constraint if exists social_calendars_workspace_account_fk');
    await pool.query('alter table crm.social_posts drop constraint if exists social_posts_workspace_calendar_fk');
    await pool.query('alter table crm.social_posts drop constraint if exists social_posts_workspace_account_fk');
    try {
      await pool.query(
        `insert into crm.social_calendars (id, workspace_id, account_id, month)
         values ($1,$2,$3,'2026-12-01')`,
        [calendarId, foreignWorkspace, accountId],
      );
      await pool.query(
        `insert into crm.social_posts (id, workspace_id, calendar_id, account_id, slot_date, status)
         values ($1,$2,$3,$4,'2026-12-01','published')`,
        [postId, foreignWorkspace, calendarId, accountId],
      );
      await pool.query(
        `insert into crm.social_replies (id, workspace_id, account_id, kind, external_id, status)
         values ($1,$2,$3,'comment',$4,'new')`,
        [replyId, foreignWorkspace, accountId, `external-${replyId}`],
      );
    } finally {
      await pool.query(
        `alter table crm.social_calendars add constraint social_calendars_workspace_account_fk
         foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id)
         on delete cascade not valid`,
      );
      await pool.query(
        `alter table crm.social_posts add constraint social_posts_workspace_calendar_fk
         foreign key (workspace_id, calendar_id) references crm.social_calendars (workspace_id, id)
         on delete cascade not valid`,
      );
      await pool.query(
        `alter table crm.social_posts add constraint social_posts_workspace_account_fk
         foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id)
         on delete cascade not valid`,
      );
    }
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1)', [[workspace, foreignWorkspace]]);
    await closeDbPool();
    vi.unstubAllEnvs();
  });

  it('does not expose a foreign company name or count foreign posts and replies for an owned account', async () => {
    const result = await listSocialAccounts(user);
    expect(result.status).toBe(200);
    const accounts = (result.body as { accounts: Array<{ id: string; companyId: string | null; companyName: string | null; published: number; inbox: number }> }).accounts;
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ id: accountId, companyId: null, companyName: null, published: 0, inbox: 0 });
    expect(JSON.stringify(result.body)).not.toContain('بيانات شركة أجنبية');
    expect(JSON.stringify(result.body)).not.toContain(companyId);
  });
});
