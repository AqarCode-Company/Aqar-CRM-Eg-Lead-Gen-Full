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
  const sendReplyId = `inbox-reply-send-${run}`;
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
    // A connected account needs an openable token for the send path. The key is set here on
    // purpose: a CI-provided placeholder may not decode to 32 bytes, and sealing and opening happen
    // in this same process.
    process.env.ASSISTANT_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const { sealSecret } = await import('./secretBox');
    await pool.query('update crm.social_accounts set token_ciphertext = $2 where id = $1', [
      accountA,
      sealSecret('test-page-token'),
    ]);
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
    await pool.query(
      `insert into crm.social_replies (id, workspace_id, account_id, kind, external_id, author_name, body, draft, status)
       values ($1,$2,$3,'comment',$4,'Guest A','Can you help?','Thanks for asking','drafted')`,
      [sendReplyId, workspaceA, accountA, `external-${sendReplyId}`],
    );
  });

  const okFetcher = (counter: { calls: number }): typeof fetch => async () => {
    counter.calls += 1;
    return new Response(JSON.stringify({ id: 'provider-id' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  it('claims the reply before the provider call, so a concurrent press cannot send it twice', async () => {
    await pool.query(
      `update crm.social_replies set status = 'drafted', draft = 'Thanks', sent_at = null, external_reply_id = null
        where id = $1`,
      [sendReplyId],
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      await gate;
      return new Response(JSON.stringify({ id: 'provider-claim' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const first = inbox.sendReply(user, { id: sendReplyId, draft: 'Thanks' }, fetcher);
    // Wait until the claim is visible to another request.
    for (let i = 0; i < 200; i += 1) {
      const row = await pool.query('select status from crm.social_replies where id = $1', [sendReplyId]);
      if (row.rows[0]?.status === 'approved') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const second = await inbox.sendReply(user, { id: sendReplyId, draft: 'Thanks' }, fetcher);
    release();
    const firstResult = await first;

    expect(second.status).toBe(409);
    expect(firstResult.status).toBe(200);
    expect(calls).toBe(1);
  });

  it('refuses a replay after the reply was sent', async () => {
    await pool.query(
      `update crm.social_replies set status = 'drafted', draft = 'Thanks', sent_at = null, external_reply_id = null
        where id = $1`,
      [sendReplyId],
    );
    const counter = { calls: 0 };
    const fetcher = okFetcher(counter);
    expect((await inbox.sendReply(user, { id: sendReplyId }, fetcher)).status).toBe(200);
    expect((await inbox.sendReply(user, { id: sendReplyId }, fetcher)).status).toBe(409);
    expect(counter.calls).toBe(1);
  });

  it('records an unconfirmed provider outcome instead of retrying it', async () => {
    await pool.query(
      `update crm.social_replies set status = 'drafted', draft = 'Thanks', sent_at = null, external_reply_id = null
        where id = $1`,
      [sendReplyId],
    );
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      throw new Error('socket hang up');
    };
    const result = await inbox.sendReply(user, { id: sendReplyId }, fetcher);
    expect(result.status).toBe(502);
    expect((result.body as { code: string }).code).toBe('send_unknown');
    const row = await pool.query('select status, error from crm.social_replies where id = $1', [sendReplyId]);
    expect(row.rows[0].status).toBe('failed');
    expect(String(row.rows[0].error)).toContain('did not confirm');
    expect(calls).toBe(1);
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
