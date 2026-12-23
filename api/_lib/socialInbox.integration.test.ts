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
  // One WhatsApp line, one conversation with this contact, and the messages the window tests answer.
  const whatsappAccount = `inbox-wa-account-${run}`;
  const whatsappPhone = '10999990001';
  const whatsappContact = '201000000001';
  const whatsappConversation = `inbox-wa-conversation-${run}`;
  const templateReplyId = `inbox-wa-template-${run}`;
  const unapprovedTemplateReplyId = `inbox-wa-template-draft-${run}`;
  const closedReplyId = `inbox-wa-closed-${run}`;
  const openReplyId = `inbox-wa-open-${run}`;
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
    // A connected WhatsApp line with a sealed credential, and one conversation with the contact whose
    // window each test opens or closes. Without these the channel path cannot reach a provider at all.
    await pool.query(
      `insert into crm.channel_accounts (id, workspace_id, channel, external_key, display_name, status, credentials_ciphertext)
       values ($1,$2,'whatsapp',$3,'Workspace A WhatsApp','connected',$4)`,
      [whatsappAccount, workspaceA, whatsappPhone, sealSecret('test-whatsapp-token')],
    );
    await pool.query(
      `insert into crm.channel_conversations (id, workspace_id, channel_account_id, external_contact, display_name, last_inbound_at, window_expires_at)
       values ($1,$2,$3,$4,'Guest W', now() - interval '1 hour', now() - interval '1 hour')`,
      [whatsappConversation, workspaceA, whatsappAccount, whatsappContact],
    );
    await pool.query(
      `insert into crm.whatsapp_templates (id, workspace_id, channel_account_id, name, language, category, status, body)
       values ($1,$2,$3,'order_update','ar','utility','approved','طلبك {{1}} اتشحن'),
              ($4,$2,$3,'draft_only','ar','utility','pending','لسه مستني موافقة')`,
      [`template-approved-${run}`, workspaceA, whatsappAccount, `template-pending-${run}`],
    );
  });

  /** One inbound WhatsApp message to answer, reset to the state the test needs. */
  const whatsappMessage = async (id: string, draft = 'Thanks for asking') => {
    await pool.query(
      `insert into crm.channel_messages
         (id, workspace_id, channel_account_id, conversation_id, direction, external_id, external_contact,
          author_name, kind, body, draft, status)
       values ($1,$2,$3,$4,'in',$5,$6,'Guest W','text','Do you deliver?',$7,'drafted')
       on conflict (id) do update set status = 'drafted', draft = $7, sent_at = null, delivery_status = null`,
      [id, workspaceA, whatsappAccount, whatsappConversation, `external-${id}`, whatsappContact, draft],
    );
  };

  const windowAt = (offset: string) =>
    pool.query(`update crm.channel_conversations set window_expires_at = now() ${offset} where id = $1`, [
      whatsappConversation,
    ]);

  /** Records what actually went to the provider, so a refusal can be proved by zero calls. */
  const provider = () => {
    const seen = { calls: 0, bodies: [] as Array<Record<string, unknown>> };
    const fetcher: typeof fetch = async (_input, init) => {
      seen.calls += 1;
      seen.bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ messages: [{ id: `wamid-${randomUUID()}` }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    return { seen, fetcher };
  };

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

  // The window tests come in this order on purpose: the template case decides the shape of the guard,
  // because outside the window a template is the only send that is allowed through.
  it('sends an approved template outside the closed window, and refuses one Meta has not approved', async () => {
    await windowAt("- interval '2 hours'");
    await whatsappMessage(templateReplyId);
    const { seen, fetcher } = provider();

    const sent = await inbox.sendReply(
      user,
      { id: templateReplyId, template: { name: 'order_update', language: 'ar', parameters: ['A-12'] } },
      fetcher,
    );
    expect(sent.status).toBe(200);
    expect(seen.calls).toBe(1);
    expect(seen.bodies[0]).toMatchObject({
      messaging_product: 'whatsapp',
      to: whatsappContact,
      type: 'template',
      template: { name: 'order_update', language: { code: 'ar' }, components: [{ type: 'body' }] },
    });
    const settled = await pool.query('select status from crm.channel_messages where id = $1', [templateReplyId]);
    expect(settled.rows[0].status).toBe('sent');

    await whatsappMessage(unapprovedTemplateReplyId);
    const refused = await inbox.sendReply(
      user,
      { id: unapprovedTemplateReplyId, template: { name: 'draft_only', language: 'ar' } },
      fetcher,
    );
    expect(refused.status).toBe(409);
    expect((refused.body as { code: string }).code).toBe('template_not_approved');
    expect(seen.calls).toBe(1);
  });

  it('refuses a free-form send outside the window and never calls the provider', async () => {
    await windowAt("- interval '1 hour'");
    await whatsappMessage(closedReplyId, 'Still there?');
    const { seen, fetcher } = provider();

    const refused = await inbox.sendReply(user, { id: closedReplyId, draft: 'Still there?' }, fetcher);
    expect(refused.status).toBe(409);
    expect((refused.body as { code: string }).code).toBe('window_closed');
    expect(seen.calls).toBe(0);
    // The claim is given back, so the owner can try again when the window opens instead of being
    // locked out for the length of the claim lease.
    const row = await pool.query('select status, draft from crm.channel_messages where id = $1', [closedReplyId]);
    expect(row.rows[0].status).toBe('drafted');
    expect(row.rows[0].draft).toBe('Still there?');
  });

  it('sends a free-form reply inside the window and records the outgoing message', async () => {
    await windowAt("+ interval '3 hours'");
    await whatsappMessage(openReplyId);
    const { seen, fetcher } = provider();

    const sent = await inbox.sendReply(user, { id: openReplyId, draft: 'Yes, we deliver in Cairo.' }, fetcher);
    expect(sent.status).toBe(200);
    expect(seen.calls).toBe(1);
    expect(seen.bodies[0]).toMatchObject({ type: 'text', text: { body: 'Yes, we deliver in Cairo.' } });
    const row = await pool.query('select status from crm.channel_messages where id = $1', [openReplyId]);
    expect(row.rows[0].status).toBe('sent');
    const outgoing = await pool.query(
      `select body from crm.channel_messages
        where channel_account_id = $1 and direction = 'out' and body = $2`,
      [whatsappAccount, 'Yes, we deliver in Cairo.'],
    );
    expect(outgoing.rowCount).toBe(1);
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
