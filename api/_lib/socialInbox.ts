/**
 * The inbox and the month's numbers.
 *
 * The inbox is one list whatever it came from: a comment on a post, or a direct message. Each one
 * is read from Meta, drafted in the brand's voice, and sent only after the owner approves that
 * exact text. A reply is never sent because a draft existed.
 *
 * The numbers are account-level, as Meta reports them for a day: reach, engagement, follows. Per
 * post numbers and the bookings that came from them are not in here, and the report says so rather
 * than adding a number it does not have.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { chatCompletion } from './openrouter.js';
import { resolveModelForCall } from './assistant.js';
import { accountToken, asRecord, num, text } from './socialAccounts.js';
import {
  adsRequested,
  campaignInsights,
  instagramInsights,
  listComments,
  listConversations,
  pageInsights,
  replyToComment,
  sendInstagramMessage,
} from './socialGraph.js';
import { MARKET_ENTRIES } from './socialMarket.js';
import { channelSendTarget, sendChannelTemplate, sendChannelText, type ChannelCredential, type ChannelTemplate } from './chatbotTransport.js';
import { chatbotTransaction, logChannelOutbound, type ConversationState } from './chatbotRuntime.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

// crm.inbox_items names this column channel_account_id (0013/0014); the screen and the rest of this
// file speak account_id, so the read aliases it rather than making every caller learn the view's name.
const REPLY_COLUMNS = `id, channel_account_id as account_id, kind, external_id, parent_external_id, author_name,
  author_external_id, body, permalink, received_at, draft, draft_source, status, sent_at,
  external_reply_id, error`;

export async function listReplies(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const status = text(payload.status, 20);
  const accountId = text(payload.accountId, 80) || null;
  // One read surface for every channel: crm.inbox_items unions the page comments and Instagram DMs
  // that were already here with the WhatsApp messages this layer stores, so the screen never learns
  // which table a message came from.
  const pool = getDbPool();
  const result = await pool.query(
    `select r.${REPLY_COLUMNS.split(', ').join(', r.')}, r.display_name, r.platform, r.channel, r.delivery_status,
            r.window_expires_at
       from crm.inbox_items r
      where r.workspace_id = $1
        and ($2::text is null or r.status = $2)
        and ($3::text is null or r.channel_account_id = $3)
      order by case r.status when 'new' then 0 when 'drafted' then 1 when 'approved' then 2 else 3 end,
               r.received_at desc
      limit 100`,
    [user.uid, status || null, accountId],
  );
  const counts = (
    await pool.query<{ status: string; count: number }>(
      `select status, count(*)::int count from crm.inbox_items where workspace_id = $1 group by status`,
      [user.uid],
    )
  ).rows;
  // Anything the bot handed over and nobody claimed is shown with the inbox: in-app is the
  // notification. The stale ones are escalated to email on the same read, so the escalation needs no
  // scheduler of its own.
  const handoffs = await escalateStaleHandoffs(user.uid);
  return { status: 200, body: { replies: result.rows, counts, handoffs } };
}

/**
 * Open handoffs for a workspace, and the escalation rule in one place: a handoff nobody claimed
 * within ten minutes is queued as an email to the client's team. In-app is the notification, email is
 * the escalation, and both timestamps are recorded so a miss is visible afterwards.
 *
 * The app never sends mail itself: the escalation goes into the existing comms outbox, which the email
 * agent drains.
 */
export const HANDOFF_ESCALATION_MINUTES = 10;

export async function escalateStaleHandoffs(workspaceId: string): Promise<Array<{
  id: string;
  conversation_id: string;
  reason: string;
  detail: string | null;
  created_at: string;
  escalated_at: string | null;
}>> {
  const pool = getDbPool();
  const open = await pool.query<{
    id: string;
    conversation_id: string;
    reason: string;
    detail: string | null;
    created_at: string;
    escalated_at: string | null;
  }>(
    `select id, conversation_id, reason, detail, created_at, escalated_at
       from crm.channel_handoffs
      where workspace_id = $1 and resolved_at is null
      order by created_at desc
      limit 50`,
    [workspaceId],
  );
  const stale = open.rows.filter(
    (row) =>
      !row.escalated_at &&
      Date.now() - new Date(row.created_at).getTime() >= HANDOFF_ESCALATION_MINUTES * 60_000,
  );
  for (const row of stale) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      // Claim the handoff before queueing anything: two concurrent inbox reads must not send the
      // same escalation email twice.
      const claimed = await client.query(
        `update crm.channel_handoffs set escalated_at = now()
          where id = $1 and workspace_id = $2 and escalated_at is null
          returning id`,
        [row.id, workspaceId],
      );
      if (!claimed.rowCount) {
        await client.query('rollback');
        continue;
      }
      // The escalation is an outbox row, not a send: the app never mails anything itself. With no
      // owner address there is nowhere to escalate to, so the whole claim is rolled back rather
      // than pretending a notification went out.
      const queued = await client.query(
        `insert into crm.comms_outbox (id, workspace_id, channel, address, subject, body, status)
         select $1, w.id, 'email', w.owner_email, $2, $3, 'queued'
           from crm.workspaces w
          where w.id = $4 and w.owner_email is not null and btrim(w.owner_email) <> ''`,
        [
          randomUUID(),
          'محادثة محتاجة تدخل بشري',
          `سبب التسليم: ${row.reason}\n${row.detail ?? ''}`,
          workspaceId,
        ],
      );
      if (!queued.rowCount) {
        await client.query('rollback');
        continue;
      }
      await client.query('commit');
      row.escalated_at = new Date().toISOString();
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      console.error('handoff escalation failed', row.id, error);
    } finally {
      client.release();
    }
  }
  return open.rows;
}

/**
 * Pull what came in since the last look: comments on the posts that are actually out, and the
 * Instagram direct threads. Each is stored once (the unique key is the account and Meta's id), so
 * running this again does not double the inbox.
 */
export async function syncReplies(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const accountId = text(asRecord(body).accountId, 80);
  if (!accountId) return { status: 400, body: { code: 'no_account', error: 'Which account?' } };
  const connected = await accountToken(user.uid, accountId);
  if (!connected.ok) return connected.result;
  const account = connected.account;
  const token = connected.token;
  const pool = getDbPool();

  const posts = (
    await pool.query<{ external_id: string }>(
      `select external_id from crm.social_posts
        where workspace_id = $1 and account_id = $2 and status = 'published' and external_id is not null
        order by published_at desc nulls last limit 20`,
      [user.uid, accountId],
    )
  ).rows;

  let added = 0;
  for (const post of posts) {
    const comments = await listComments(post.external_id, token, fetcher);
    for (const comment of comments.data?.data ?? []) {
      if (!comment.id) continue;
      const result = await pool.query(
        `insert into crm.social_replies
           (id, workspace_id, account_id, kind, external_id, parent_external_id, author_name,
            author_external_id, body, permalink, received_at, status)
         values ($1, $2, $3, 'comment', $4, $5, $6, $7, $8, $9, coalesce($10::timestamptz, now()), 'new')
         on conflict (account_id, external_id) do nothing`,
        [
          randomUUID(),
          user.uid,
          accountId,
          comment.id,
          post.external_id,
          comment.from?.name ?? null,
          comment.from?.id ?? null,
          comment.message ?? null,
          comment.permalink_url ?? null,
          comment.timestamp ?? null,
        ],
      );
      added += result.rowCount ?? 0;
    }
  }

  if (account.platform === 'instagram_business' && account.page_id) {
    const threads = await listConversations(account.page_id, token, fetcher);
    for (const thread of threads.data?.data ?? []) {
      const person = thread.participants?.data?.[0];
      for (const message of thread.messages?.data ?? []) {
        if (!message.id) continue;
        // The account's own messages are not inbound; only what the guest wrote belongs in the inbox.
        if (message.from?.id && message.from.id === account.external_id) continue;
        const result = await pool.query(
          `insert into crm.social_replies
             (id, workspace_id, account_id, kind, external_id, parent_external_id, author_name,
              author_external_id, body, received_at, status)
           values ($1, $2, $3, 'dm', $4, $5, $6, $7, $8, coalesce($9::timestamptz, now()), 'new')
           on conflict (account_id, external_id) do nothing`,
          [
            randomUUID(),
            user.uid,
            accountId,
            message.id,
            message.from?.id ?? person?.id ?? null,
            message.from?.username ?? person?.username ?? person?.name ?? null,
            message.from?.id ?? person?.id ?? null,
            message.message ?? null,
            message.created_time ?? null,
          ],
        );
        added += result.rowCount ?? 0;
      }
    }
  }

  return { status: 200, body: { added, checkedPosts: posts.length } };
}

/**
 * A draft reply, in the page's own voice. It is stored as a draft, never as a sent message: the
 * owner's approval is what makes it go out, one reply at a time.
 */
export async function draftReply(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which reply?' } };
  const pool = getDbPool();
  const row = (
    await pool.query<{ id: string; account_id: string; kind: string; body: string | null; author_name: string | null; brand_voice: Record<string, unknown> | null; display_name: string | null; company_name: string | null }>(
      `select r.id, r.account_id, r.kind, r.body, r.author_name, a.brand_voice, a.display_name, c.name_ar company_name
         from crm.social_replies r
         join crm.social_accounts a on a.id = r.account_id and a.workspace_id = r.workspace_id
         left join crm.companies c on c.id = a.company_id and c.workspace_id = a.workspace_id
        where r.id = $1 and r.workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  if (!row) return { status: 404, body: { code: 'not_found', error: 'No such reply.' } };
  if (!row.body) return { status: 409, body: { code: 'empty', error: 'There is no text to answer.' } };

  const model = await resolveDefaultModel(user.uid);
  if (!model.ok) return { status: model.status, body: { code: 'no_model', error: model.error } };

  const voice = (row.brand_voice ?? {}) as { tone?: string; facts?: string[]; avoid?: string[] };
  const facts = (voice.facts ?? []).filter(Boolean).join(' · ');
  const avoid = (voice.avoid ?? []).filter(Boolean).join(' · ');
  const answer = await chatCompletion({
    key: model.config.key,
    model: model.model.id,
    baseUrl: model.config.baseUrl ?? undefined,
    temperature: 0.4,
    maxTokens: 400,
    messages: [
      {
        role: 'system',
        content: [
          `أنت بتكتب رد باسم ${row.company_name ?? row.display_name ?? 'الصفحة'} على ${row.kind === 'dm' ? 'رسالة خاصة' : 'كومنت'}.`,
          'الرد قصير: سطرين أو ثلاثة. عربي مصري، مؤدب، من غير مبالغة.',
          'ممنوع تخترع سعر أو موعد أو سياسة. لو الضيف بيسأل عن حاجة مش في المعطيات، اسأله سؤال يوضح أو قوله إنك هتتأكد وترجعله.',
          facts ? `حقائق مسموح استخدامها: ${facts}` : '',
          avoid ? `ممنوع تقوله: ${avoid}` : '',
          voice.tone ? `صوت البراند: ${voice.tone}` : '',
          'رجّع نص الرد فقط، من غير أي شرح.',
        ]
          .filter(Boolean)
          .join('\n'),
      },
      { role: 'user', content: `نص الرسالة: ${row.body}` },
    ],
  });
  if (!answer.ok || !answer.text.trim()) {
    return { status: 502, body: { code: 'model_failed', error: answer.error ?? 'The model returned nothing.' } };
  }
  const draft = answer.text.trim().slice(0, 1500);
  const saved = await pool.query(
    `update crm.social_replies as r
        set draft = $3, draft_source = 'assistant', status = 'drafted', updated_at = now()
      where r.id = $1 and r.workspace_id = $2 and r.status in ('new', 'drafted')
        and exists (
          select 1 from crm.social_accounts a
           where a.id = r.account_id and a.workspace_id = r.workspace_id
        )
      returning r.id`,
    [id, user.uid, draft],
  );
  if (!saved.rowCount) return { status: 409, body: { code: 'locked', error: 'That reply cannot be edited now.' } };
  return { status: 200, body: { draft } };
}

export async function saveReplyDraft(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const draft = text(payload.draft, 1500);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which reply?' } };
  if (!draft) return { status: 400, body: { code: 'empty', error: 'The reply is empty.' } };
  const result = await getDbPool().query(
    `update crm.social_replies as r
        set draft = $3, draft_source = 'human', status = 'drafted', updated_at = now()
      where r.id = $1 and r.workspace_id = $2 and r.status in ('new', 'drafted')
        and exists (
          select 1 from crm.social_accounts a
           where a.id = r.account_id and a.workspace_id = r.workspace_id
        )
      returning r.id`,
    [id, user.uid, draft],
  );
  if (!result.rowCount) return { status: 409, body: { code: 'locked', error: 'That reply cannot be edited now.' } };
  return { status: 200, body: { draft } };
}

/** How long a claim may be held before another press may reclaim it (the provider call is bounded far below it). */
const SEND_CLAIM_LEASE_MINUTES = 10;
/** The provider call is abandoned after this, so a hung request cannot outlive the claim lease. */
const SEND_TIMEOUT_MS = 15_000;

function boundedFetcher(fetcher: typeof fetch): typeof fetch {
  return (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
}

/**
 * A WhatsApp or Telegram message, answered from the same button as a comment.
 *
 * These rows live in crm.channel_messages, not in crm.social_replies, so the claim in sendReply
 * never matches one - before this, the inbox showed a compose box and a Send button for a WhatsApp message
 * and the API answered not_found. The claim, the release and the write-back keep the shape of the
 * reply path; the one rule that is different is Meta's 24-hour service window. A free-form answer is
 * legal only while that window is open, and outside it the only thing that may go out is a template
 * Meta has already approved. The screen hides the button outside the window, but the screen is not
 * the guard: this is.
 *
 * Returns null when the id is not a channel message at all, so the caller answers not_found itself.
 */
async function sendChannelItem(
  user: AuthUser,
  id: string,
  requestedDraft: string,
  template: ChannelTemplate | null,
  fetcher: typeof fetch,
): Promise<DbApiResult | null> {
  const pool = getDbPool();
  const claimed = await pool.query<{
    id: string;
    channel_account_id: string;
    conversation_id: string | null;
    external_contact: string | null;
    draft: string | null;
    channel: string;
  }>(
    `update crm.channel_messages m
        set status = 'approved',
            draft = coalesce(nullif($3, ''), m.draft),
            updated_at = now()
       from crm.channel_accounts a
      where m.id = $1 and m.workspace_id = $2
        and a.workspace_id = m.workspace_id and a.id = m.channel_account_id
        and m.direction = 'in'
        and (m.status in ('new', 'drafted', 'failed')
             or (m.status = 'approved' and m.updated_at < now() - make_interval(mins => $4)))
    returning m.id, m.channel_account_id, m.conversation_id, m.external_contact, m.draft, a.channel`,
    [id, user.uid, requestedDraft, SEND_CLAIM_LEASE_MINUTES],
  );
  const row = claimed.rows[0];
  if (!row) {
    const current = await pool.query<{ status: string }>(
      `select m.status from crm.channel_messages m where m.id = $1 and m.workspace_id = $2`,
      [id, user.uid],
    );
    const status = current.rows[0]?.status;
    if (!status) return null;
    if (status === 'sent') return { status: 409, body: { code: 'already_sent', error: 'This message is already out.' } };
    if (status === 'ignored') return { status: 409, body: { code: 'ignored', error: 'This message was ignored.' } };
    return { status: 409, body: { code: 'send_in_progress', error: 'A send for this message is already in progress.' } };
  }

  // Give the claim back when the send cannot start, so a refusal is not a ten-minute lock.
  const release = () =>
    pool.query(
      `update crm.channel_messages
          set status = case when draft is null or draft = '' then 'new' else 'drafted' end,
              updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid],
    );

  // The window the banner drew is the window this reads: one row of crm.inbox_items, the same view
  // listReplies reads, so the guard and the screen cannot disagree about whether it is open.
  const item = (
    await pool.query<{ channel: string; window_expires_at: Date | null }>(
      `select channel, window_expires_at from crm.inbox_items where workspace_id = $1 and id = $2 limit 1`,
      [user.uid, id],
    )
  ).rows[0];
  const channel = item?.channel ?? row.channel;
  const windowClosed =
    channel === 'whatsapp' && (!item?.window_expires_at || new Date(item.window_expires_at).getTime() <= Date.now());
  const words = row.draft ?? '';

  if (!template && windowClosed) {
    await release();
    return {
      status: 409,
      body: {
        code: 'window_closed',
        error: 'The 24-hour window on this conversation is closed, so only an approved template can be sent.',
      },
    };
  }
  if (!template && !words) {
    await release();
    return { status: 409, body: { code: 'no_draft', error: 'Write the reply first.' } };
  }
  if (!row.external_contact) {
    await release();
    return { status: 409, body: { code: 'no_recipient', error: 'This message has no sender id to answer.' } };
  }

  let approved: ChannelTemplate | null = null;
  if (template) {
    const stored = (
      await pool.query<{ name: string; language: string }>(
        `select name, language from crm.whatsapp_templates
          where workspace_id = $1 and channel_account_id = $2 and name = $3 and language = $4 and status = 'approved'`,
        [user.uid, row.channel_account_id, template.name, template.language],
      )
    ).rows[0];
    if (!stored || channel !== 'whatsapp') {
      await release();
      return {
        status: 409,
        body: { code: 'template_not_approved', error: 'Only a template Meta has approved may be sent on this conversation.' },
      };
    }
    approved = { name: stored.name, language: stored.language, parameters: template.parameters };
  }

  const account = (
    await pool.query<ChannelCredential>(
      `select channel, external_key, status, credentials_ciphertext, social_account_id
         from crm.channel_accounts where workspace_id = $1 and id = $2`,
      [user.uid, row.channel_account_id],
    )
  ).rows[0];
  const target = account ? await channelSendTarget(pool, user.uid, account) : null;
  if (!target) {
    await release();
    return { status: 409, body: { code: 'not_connected', error: 'This channel is not connected.' } };
  }

  const send = boundedFetcher(fetcher);
  const contact = row.external_contact;
  const outcome = approved
    ? await sendChannelTemplate({ ...target, contact, template: approved }, send)
    : await sendChannelText({ ...target, contact, body: words }, send);

  if (outcome.kind !== 'sent') {
    await pool.query(
      `update crm.channel_messages set status = 'failed', delivery_status = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid, outcome.kind],
    );
    return outcome.kind === 'uncertain'
      ? {
          status: 502,
          body: {
            code: 'send_unknown',
            error: 'The provider did not confirm the send. Check the platform before sending again.',
          },
        }
      : { status: 502, body: { code: 'send_failed', error: 'The channel did not accept the reply.' } };
  }

  const written = await chatbotTransaction(async (client) => {
    if (row.conversation_id) {
      const conversation = (
        await client.query<ConversationState>(
          `select * from crm.channel_conversations
            where workspace_id = $1 and channel_account_id = $2 and id = $3 for no key update`,
          [user.uid, row.channel_account_id, row.conversation_id],
        )
      ).rows[0];
      if (conversation) {
        await logChannelOutbound(client, conversation, {
          providerId: outcome.providerId,
          body: approved ? `[template] ${approved.name}` : words,
          human: true,
        });
      }
    }
    const settled = await client.query(
      `update crm.channel_messages set status = 'sent', sent_at = now(), delivery_status = 'sent', updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid],
    );
    return settled.rowCount ?? 0;
  });
  if (!written) {
    return { status: 409, body: { code: 'send_conflict', error: 'The message changed while it was being sent.' } };
  }
  return { status: 200, body: { sent: true, externalId: outcome.providerId } };
}

/**
 * Approve the exact words, then send. One action does both, because a half-approved reply is nothing.
 *
 * `approved` is also the persisted in-flight claim: it is written atomically before the provider is
 * called, so a second press (or a retry after a crash) cannot send the same reply twice. A claim
 * older than the lease is reclaimable, and the provider call is bounded well below the lease. The
 * write-back is guarded by the claim; an outcome the provider did not confirm is recorded for the
 * owner instead of being retried automatically.
 */
export async function sendReply(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which reply?' } };
  const pool = getDbPool();
  const requestedDraft = text(payload.draft, 1500);
  // A template is named explicitly, never chosen for the owner: outside the window it is the only
  // thing that may go out, and it still has to be one Meta approved.
  const templateInput = asRecord(payload.template);
  const templateName = text(templateInput.name, 100);
  const templateParameters = Array.isArray(templateInput.parameters) ? templateInput.parameters : [];
  const template: ChannelTemplate | null = templateName
    ? {
        name: templateName,
        language: text(templateInput.language, 20) || 'ar',
        parameters: templateParameters
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.slice(0, 1000))
          .slice(0, 10),
      }
    : null;

  const claimed = await pool.query<{
    id: string;
    account_id: string;
    kind: 'comment' | 'dm';
    external_id: string;
    parent_external_id: string | null;
    draft: string | null;
    platform: string;
    page_id: string | null;
  }>(
    `update crm.social_replies r
        set status = 'approved',
            draft = coalesce(nullif($3, ''), r.draft),
            draft_source = case when nullif($3, '') is null then r.draft_source else 'human' end,
            error = null,
            updated_at = now()
       from crm.social_accounts a
      where r.id = $1 and r.workspace_id = $2
        and a.id = r.account_id and a.workspace_id = r.workspace_id
        and (r.status in ('new', 'drafted', 'failed')
             or (r.status = 'approved' and r.updated_at < now() - make_interval(mins => $4)))
    returning r.id, r.account_id, r.kind, r.external_id, r.parent_external_id, r.draft,
              a.platform, a.page_id`,
    [id, user.uid, requestedDraft, SEND_CLAIM_LEASE_MINUTES],
  );
  const row = claimed.rows[0];
  if (!row) {
    // A WhatsApp or Telegram message is not a crm.social_replies row at all: it is a channel message,
    // and it carries the service window that decides whether an answer may go out.
    const channelItem = await sendChannelItem(user, id, requestedDraft, template, fetcher);
    if (channelItem) return channelItem;
    // Nothing was claimed: say precisely why, and never reveal a reply outside this workspace.
    const current = await pool.query<{ status: string }>(
      `select r.status
         from crm.social_replies r
         join crm.social_accounts a on a.id = r.account_id and a.workspace_id = r.workspace_id
        where r.id = $1 and r.workspace_id = $2`,
      [id, user.uid],
    );
    const status = current.rows[0]?.status;
    if (!status) return { status: 404, body: { code: 'not_found', error: 'No such reply.' } };
    if (status === 'sent') return { status: 409, body: { code: 'already_sent', error: 'This reply is already out.' } };
    if (status === 'ignored') return { status: 409, body: { code: 'ignored', error: 'This reply was ignored.' } };
    return { status: 409, body: { code: 'send_in_progress', error: 'A send for this reply is already in progress.' } };
  }

  const words = row.draft ?? '';
  // Give the claim back when the send cannot start, so a refusal is not a ten-minute lock.
  const release = () =>
    pool.query(
      `update crm.social_replies
          set status = case when draft is null or draft = '' then 'new' else 'drafted' end,
              updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid],
    );

  if (!words) {
    await release();
    return { status: 409, body: { code: 'no_draft', error: 'Write the reply first.' } };
  }

  let connected: Awaited<ReturnType<typeof accountToken>>;
  try {
    connected = await accountToken(user.uid, row.account_id);
  } catch (error) {
    // A lookup that throws must not leave the freshly written claim behind for ten minutes.
    await release().catch(() => undefined);
    throw error;
  }
  if (!connected.ok) {
    await release();
    return connected.result;
  }
  const token = connected.token;

  if (row.kind === 'dm' && (!row.parent_external_id || !row.page_id)) {
    await release();
    return { status: 409, body: { code: 'no_recipient', error: 'This message has no sender id to answer.' } };
  }

  // The provider may or may not have received a request that produced no answer. Record the
  // ambiguity; never retry this blindly.
  const recordUnknown = async (): Promise<DbApiResult> => {
    const warning = 'The provider did not confirm the send. Check the platform before sending again.';
    await pool.query(
      `update crm.social_replies set status = 'failed', error = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid, warning],
    );
    return { status: 502, body: { code: 'send_unknown', error: warning } };
  };

  const send = boundedFetcher(fetcher);
  let sent: { ok: boolean; id?: string; error?: string; status?: number };
  try {
    if (row.kind === 'comment') {
      const result = await replyToComment(
        row.external_id,
        token,
        words,
        row.platform === 'instagram_business' ? 'instagram' : 'facebook',
        send,
      );
      sent = { ok: result.ok, id: result.data?.id, error: result.error, status: result.ok ? undefined : result.status };
    } else {
      const result = await sendInstagramMessage(row.page_id!, token, row.parent_external_id!, words, send);
      sent = { ok: result.ok, id: result.data?.message_id, error: result.error, status: result.ok ? undefined : result.status };
    }
  } catch {
    return recordUnknown();
  }

  // Status 0 means the request never got an answer (network failure or timeout), which is not proof
  // that the provider did nothing.
  if (!sent.ok && sent.status === 0) return recordUnknown();

  if (!sent.ok) {
    await pool.query(
      `update crm.social_replies set status = 'failed', error = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid, (sent.error ?? 'Meta refused the reply.').slice(0, 500)],
    );
    return { status: 502, body: { code: 'send_failed', error: sent.error ?? 'Meta refused the reply.' } };
  }

  const written = await pool.query(
    `update crm.social_replies
        set status = 'sent', sent_at = now(), external_reply_id = $3, error = null, updated_at = now()
      where id = $1 and workspace_id = $2 and status = 'approved'`,
    [id, user.uid, sent.id ?? null],
  );
  if (!written.rowCount) {
    // The claim was lost while the provider call ran; the message may be out. Report it as a
    // conflict rather than a clean success.
    return { status: 409, body: { code: 'send_conflict', error: 'The reply changed while it was being sent.' } };
  }
  return { status: 200, body: { sent: true, externalId: sent.id ?? null } };
}

export async function ignoreReply(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which reply?' } };
  const result = await getDbPool().query(
    `update crm.social_replies as r set status = 'ignored', updated_at = now()
      where r.id = $1 and r.workspace_id = $2 and r.status in ('new', 'drafted')
        and exists (
          select 1 from crm.social_accounts a
           where a.id = r.account_id and a.workspace_id = r.workspace_id
        )`,
    [id, user.uid],
  );
  if (!result.rowCount) return { status: 409, body: { code: 'locked', error: 'That reply cannot be closed now.' } };
  return { status: 200, body: { ignored: true } };
}

/** The account's own numbers for a month, one row per day. */
export async function syncMetrics(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const accountId = text(payload.accountId, 80);
  const month = text(payload.month, 7);
  if (!accountId || !/^\d{4}-\d{2}$/.test(month)) {
    return { status: 400, body: { code: 'bad_request', error: 'An account and a month (yyyy-mm) are needed.' } };
  }
  const connected = await accountToken(user.uid, accountId);
  if (!connected.ok) return connected.result;
  const account = connected.account;
  const token = connected.token;
  const [year, monthIndex] = month.split('-').map(Number);
  const since = `${month}-01`;
  const until = new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10);

  const read =
    account.platform === 'instagram_business'
      ? await instagramInsights(account.external_id ?? '', token, since, until, fetcher)
      : await pageInsights(account.external_id ?? '', token, since, until, fetcher);
  if (!read.ok) return { status: 502, body: { code: 'graph_failed', error: read.error ?? 'Meta refused the read.' } };

  const byDay = new Map<string, { impressions?: number; reach?: number; engagements?: number; profile_visits?: number }>();
  for (const metric of read.data?.data ?? []) {
    for (const point of metric.values ?? []) {
      if (!point.end_time) continue;
      const day = point.end_time.slice(0, 10);
      const row = byDay.get(day) ?? {};
      if (metric.name === 'page_impressions') row.impressions = point.value ?? 0;
      if (metric.name === 'page_engaged_users') row.engagements = point.value ?? 0;
      if (metric.name === 'reach') row.reach = point.value ?? 0;
      if (metric.name === 'profile_views') row.profile_visits = point.value ?? 0;
      byDay.set(day, row);
    }
  }
  let written = 0;
  for (const [day, values] of byDay) {
    const result = await getDbPool().query(
      `insert into crm.social_metrics as current_metric
         (id, workspace_id, account_id, day, source, impressions, reach, engagements, profile_visits, raw)
       values ($1, $2, $3, $4, 'graph', $5, $6, $7, $8, $9::jsonb)
       on conflict (account_id, day) do update
          set impressions = excluded.impressions, reach = excluded.reach,
              engagements = excluded.engagements, profile_visits = excluded.profile_visits,
              raw = excluded.raw, fetched_at = now()
        where current_metric.workspace_id = excluded.workspace_id
       returning id`,
      [
        randomUUID(),
        user.uid,
        accountId,
        day,
        values.impressions ?? null,
        values.reach ?? null,
        values.engagements ?? null,
        values.profile_visits ?? null,
        JSON.stringify(values),
      ],
    );
    written += result.rowCount ?? 0;
  }
  return { status: 200, body: { days: written, from: since, to: until } };
}

/** Ads, read only: what a campaign did in a period, from the ad account the owner names. */
export async function syncAds(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const payload = asRecord(body);
  const accountId = text(payload.accountId, 80);
  const adAccountId = text(payload.adAccountId, 80);
  const month = text(payload.month, 7);
  if (!accountId || !adAccountId || !/^\d{4}-\d{2}$/.test(month)) {
    return { status: 400, body: { code: 'bad_request', error: 'An account, an ad account and a month are needed.' } };
  }
  // The ad account becomes part of a Graph path; only Meta's numeric form (with or without act_) is
  // accepted so the value cannot alter the requested endpoint.
  if (!/^(act_)?\d{1,32}$/.test(adAccountId)) {
    return { status: 400, body: { code: 'bad_ad_account', error: 'The ad account must be numeric, for example act_1234567890.' } };
  }
  // No ads scope is requested until the ads work is real, so there is nothing to read yet. Saying
  // that plainly beats a Meta permission error the owner cannot act on.
  if (!adsRequested()) {
    return {
      status: 409,
      body: {
        code: 'ads_not_enabled',
        error: 'Ads are not enabled yet: this build does not ask Meta for ads_read, so no ad account can be read.',
      },
    };
  }
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const connected = await accountToken(user.uid, accountId);
  if (!connected.ok) return connected.result;
  const [year, monthIndex] = month.split('-').map(Number);
  const since = `${month}-01`;
  const until = new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10);
  const read = await campaignInsights(adAccountId, connected.token, { since, until }, fetcher);
  if (!read.ok) return { status: 502, body: { code: 'graph_failed', error: read.error ?? 'Meta refused the read.' } };

  let written = 0;
  for (const row of read.data?.data ?? []) {
    if (!row.campaign_id) continue;
    const spend = Number(row.spend ?? 0);
    const action = (row.actions ?? []).find((entry) => entry.action_type === 'offsite_conversion.fb_pixel_purchase')
      ?? (row.actions ?? [])[0];
    const result = await getDbPool().query(
      `insert into crm.social_ad_reads as current_ad_read
         (id, workspace_id, account_id, campaign_external_id, name, status, spend_minor, currency,
          impressions, clicks, results, result_label, period_start, period_end)
       values ($1, $2, $3, $4, $5, null, $6, 'EGP', $7, $8, $9, $10, $11, $12)
       on conflict (account_id, campaign_external_id, period_start, period_end) do update
          set spend_minor = excluded.spend_minor, impressions = excluded.impressions,
              clicks = excluded.clicks, results = excluded.results, result_label = excluded.result_label,
              fetched_at = now()
        where current_ad_read.workspace_id = excluded.workspace_id
       returning id`,
      [
        randomUUID(),
        user.uid,
        accountId,
        row.campaign_id,
        row.campaign_name ?? null,
        Number.isFinite(spend) ? Math.round(spend * 100) : null,
        Number(row.impressions ?? 0) || null,
        Number(row.clicks ?? 0) || null,
        action ? Number(action.value ?? 0) || null : null,
        action?.action_type ?? null,
        since,
        until,
      ],
    );
    written += result.rowCount ?? 0;
  }
  return { status: 200, body: { campaigns: written, from: since, to: until } };
}

/**
 * The month's report: what was published, what came back and how fast it was answered, what the
 * account reached, and what the ads did. What it does not have, it says it does not have.
 */
export async function monthlyReport(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const accountId = text(payload.accountId, 80);
  const month = text(payload.month, 7);
  if (!accountId || !/^\d{4}-\d{2}$/.test(month)) {
    return { status: 400, body: { code: 'bad_request', error: 'An account and a month (yyyy-mm) are needed.' } };
  }
  const pool = getDbPool();
  const [year, monthIndex] = month.split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10);

  const posts = (
    await pool.query<{ status: string; format: string; count: number }>(
      `select status, format, count(*)::int count from crm.social_posts
        where workspace_id = $1 and account_id = $2 and slot_date between $3 and $4
        group by status, format`,
      [user.uid, accountId, start, end],
    )
  ).rows;
  const replies = (
    await pool.query<{ received: number; sent: number; ignored: number; waiting: number; median_minutes: number | null }>(
      `select count(*)::int received,
              count(*) filter (where status = 'sent')::int sent,
              count(*) filter (where status = 'ignored')::int ignored,
              count(*) filter (where status in ('new', 'drafted', 'approved'))::int waiting,
              percentile_cont(0.5) within group (
                order by extract(epoch from (sent_at - received_at)) / 60
              ) filter (where sent_at is not null) median_minutes
         from crm.social_replies
        where workspace_id = $1 and account_id = $2 and received_at::date between $3 and $4`,
      [user.uid, accountId, start, end],
    )
  ).rows[0];
  const metrics = (
    await pool.query<{ impressions: number; reach: number; engagements: number; profile_visits: number; days: number }>(
      `select coalesce(sum(impressions), 0)::int impressions, coalesce(sum(reach), 0)::int reach,
              coalesce(sum(engagements), 0)::int engagements, coalesce(sum(profile_visits), 0)::int profile_visits,
              count(*)::int days
         from crm.social_metrics
        where workspace_id = $1 and account_id = $2 and day between $3 and $4`,
      [user.uid, accountId, start, end],
    )
  ).rows[0];
  const ads = (
    await pool.query<{ spend_minor: number; impressions: number; clicks: number; results: number; campaigns: number }>(
      `select coalesce(sum(spend_minor), 0)::bigint spend_minor, coalesce(sum(impressions), 0)::bigint impressions,
              coalesce(sum(clicks), 0)::bigint clicks, coalesce(sum(results), 0)::bigint results,
              count(*)::int campaigns
         from crm.social_ad_reads
        where workspace_id = $1 and account_id = $2 and period_start >= $3 and period_end <= $4`,
      [user.uid, accountId, start, end],
    )
  ).rows[0];

  const gaps: string[] = [];
  if (!metrics?.days) gaps.push('أرقام الوصول مش مسحوبة للشهر ده: شغّل "تحديث الأرقام" وهييجي من Meta.');
  gaps.push('أرقام كل بوست لوحده مش مسحوبة؛ التقرير على مستوى الحساب.');
  gaps.push('الحجوزات اللي جت من البوستات مش في التقرير: دي بتتجاب من محرك الحجز، مش من Meta.');

  return {
    status: 200,
    body: {
      month,
      from: start,
      to: end,
      posts,
      replies: replies ?? { received: 0, sent: 0, ignored: 0, waiting: 0, median_minutes: null },
      metrics: metrics ?? { impressions: 0, reach: 0, engagements: 0, profile_visits: 0, days: 0 },
      ads: ads ?? { spend_minor: 0, impressions: 0, clicks: 0, results: 0, campaigns: 0 },
      gaps,
    },
  };
}

/** The market library, for the screen that shows what a post is answering. */
export async function marketLibrary(): Promise<DbApiResult> {
  return { status: 200, body: { entries: MARKET_ENTRIES } };
}

/** The workspace's default model, for the reply drafter. */
async function resolveDefaultModel(
  workspaceId: string,
): Promise<
  | { ok: true; config: { key: string; baseUrl: string | null }; model: { id: string } }
  | { ok: false; status: number; error: string }
> {
  const pool = getDbPool();
  const settings = (
    await pool.query<{ provider_id: string | null; model_id: string | null }>(
      `select provider_id, model_id from crm.assistant_settings where workspace_id = $1`,
      [workspaceId],
    )
  ).rows[0];
  const providers = (
    await pool.query<{ id: string; models: unknown }>(
      `select id, models from crm.assistant_providers
        where workspace_id = $1 and enabled = true and key_ciphertext is not null
        order by created_at asc`,
      [workspaceId],
    )
  ).rows;
  const active = providers.find((entry) => entry.id === settings?.provider_id) ?? providers[0];
  if (!active) return { ok: false, status: 409, error: 'No assistant provider with a key. Add one in الإعدادات.' };
  const models = Array.isArray(active.models) ? (active.models as Array<{ id?: string; probe?: { status?: string } }>) : [];
  const model = models.find((entry) => entry.id && entry.probe?.status === 'ok') ?? models.find((entry) => entry.id);
  if (!model?.id) return { ok: false, status: 409, error: 'The assistant provider has no model selected.' };
  const resolved = await resolveModelForCall(workspaceId, active.id, model.id);
  if (!resolved.ok) return { ok: false, status: resolved.status, error: resolved.error };
  return { ok: true, config: { key: resolved.config.key, baseUrl: resolved.config.baseUrl ?? null }, model: { id: resolved.model.id } };
}
