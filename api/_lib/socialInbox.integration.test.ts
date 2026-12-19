import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('social inbox workspace boundaries (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspaceA = `inbox-tenant-a-${run}`;
  const workspaceB = `inbox-tenant-b-${run}`;
  const accountA = `inbox-account-a-${run}`;
  const accountB = `inbox-account-b-${run}`;
  const ownReply = `inbox-reply-own-${run}`;
  const foreignReply = `inbox-reply-foreign-${run}`;
  const mismatchedReply = `inbox-reply-mismatch-${run}`;
  const user = { uid: workspaceA, email: `${workspaceA}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let inbox: typeof import('./socialInbox');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    inbox = await import('./socialInbox');

    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email, is_demo) values ($1,$1,$2,false), ($3,$3,$4,false)',
      [workspaceA, user.email, workspaceB, `${workspaceB}@example.invalid`],
    );
    await pool.query(
      `insert into crm.social_accounts (id, workspace_id, platform, external_id, display_name, page_id, status)
       values ($1,$2,'facebook_page',$3,'Workspace A Page','page-a','connected'),
              ($4,$5,'facebook_page',$6,'Workspace B Page','page-b','connected')`,
      [accountA, workspaceA, `external-${accountA}`, accountB, workspaceB, `external-${accountB}`],
    );
    await pool.query(
      `insert into crm.social_replies (id, workspace_id, account_id, kind, external_id, author_name, body, status)
       values ($1,$2,$3,'comment',$4,'Guest A','Owned comment','new'),
              ($5,$6,$7,'comment',$8,'Guest B','Foreign comment','new'),
              ($9,$2,$7,'comment',$10,'Guest B','Mismatched account comment','new')`,
      [
        ownReply, workspaceA, accountA, `external-${ownReply}`,
        foreignReply, workspaceB, accountB, `external-${foreignReply}`,
        mismatchedReply, `external-${mismatchedReply}`,
      ],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id in ($1, $2)', [workspaceA, workspaceB]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('lists only replies whose workspace and social-account ownership agree', async () => {
    const result = await inbox.listReplies(user, {});
    expect(result.status).toBe(200);
    const replies = (result.body as { replies: Array<{ id: string }> }).replies;
    expect(replies.some((row) => row.id === ownReply)).toBe(true);
    expect(replies.some((row) => row.id === foreignReply)).toBe(false);
    expect(replies.some((row) => row.id === mismatchedReply)).toBe(false);
  });

  it('does not allow draft, ignore, or send operations against another workspace reply', async () => {
    let fetchCalls = 0;
    const fetcher: typeof fetch = async () => {
      fetchCalls += 1;
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    };

    for (const id of [foreignReply, mismatchedReply]) {
      const draft = await inbox.saveReplyDraft(user, { id, draft: 'Unauthorized edit' });
      const ignored = await inbox.ignoreReply(user, { id });
      const sent = await inbox.sendReply(user, { id, draft: 'Unauthorized send' }, fetcher);
      expect(draft.status).toBe(409);
      expect(ignored.status).toBe(409);
      expect(sent.status).toBe(404);
    }
    expect(fetchCalls).toBe(0);

    const stored = await pool.query(
      'select id, status, draft from crm.social_replies where id = any($1::text[]) order by id',
      [[foreignReply, mismatchedReply]],
    );
    expect(stored.rows.every((row) => row.status === 'new' && row.draft === null)).toBe(true);
  });
});
