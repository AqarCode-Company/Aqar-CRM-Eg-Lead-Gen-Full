import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool } from './db.js';
import { matchChatbot, type FaqAnswer } from './chatbotMatcher.js';
import { replyMode } from './channelPolicy.js';
import { openSecret } from './secretBox.js';
import { graphBase } from './socialGraph.js';

export interface ConversationState {
  id: string;
  workspace_id: string;
  channel_account_id: string;
  external_contact: string;
  last_inbound_at: Date | null;
  last_human_reply_at: Date | null;
  low_confidence_streak: number;
  bot_paused: boolean;
  needs_human: boolean;
}

export async function chatbotTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const result = await run(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function readFaq(client: Pick<PoolClient, 'query'>, workspaceId: string, botId: string): Promise<(FaqAnswer & { id: string })[]> {
  return (await client.query<FaqAnswer & { id: string }>(
    `select id, question, answer from crm.chatbot_answers where workspace_id = $1 and bot_id = $2
      order by question_key`, [workspaceId, botId],
  )).rows;
}

export async function handToTeam(client: PoolClient, cv: ConversationState, reason: string, detail: string): Promise<number> {
  const created = await client.query(
    `insert into crm.channel_handoffs (id, workspace_id, conversation_id, reason, detail, notified_at)
     select $1, $2, $3, $4, $5, now() where not exists (
       select 1 from crm.channel_handoffs where workspace_id = $2 and conversation_id = $3 and reason = $4 and resolved_at is null
     )`, [randomUUID(), cv.workspace_id, cv.id, reason, detail.slice(0, 500)],
  );
  await client.query(
    `update crm.channel_conversations set needs_human = true, bot_paused = true, updated_at = now()
      where id = $1 and workspace_id = $2`, [cv.id, cv.workspace_id],
  );
  return created.rowCount ?? 0;
}

/** Runs in the inbound transaction, with the conversation row locked. No network or model call. */
export async function recordChatbotInbound(client: PoolClient, input: {
  conversation: ConversationState; messageId: string; text: string; timestamp: Date; now: Date;
}): Promise<{ active: boolean; pending: boolean; handoffs: number }> {
  const cv = input.conversation;
  const bot = (await client.query<{ id: string }>(
    `select b.id from crm.chatbots b join crm.channel_accounts a
       on (a.workspace_id, a.id) = (b.workspace_id, b.channel_account_id)
      where b.workspace_id = $1 and b.channel_account_id = $2 and b.enabled and a.status = 'connected'`,
    [cv.workspace_id, cv.channel_account_id],
  )).rows[0];
  if (!bot) return { active: false, pending: false, handoffs: 0 };
  const insert = (decision: string, reason: string | null, reply: string | null) => client.query(
    `insert into crm.chatbot_decisions (inbound_message_id, workspace_id, channel_account_id, bot_id, decision, reason, reply, delivery)
     values ($1, $2, $3, $4, $5, $6, $7, case when $7::text is null then 'none' else 'pending' end)`,
    [input.messageId, cv.workspace_id, cv.channel_account_id, bot.id, decision, reason, reply],
  );
  if (cv.last_inbound_at && input.timestamp < cv.last_inbound_at) {
    await insert('hold', 'older_inbound', null);
    return { active: true, pending: false, handoffs: 0 };
  }
  if (replyMode(cv.last_inbound_at, input.now) !== 'free_form') {
    await insert('handoff', 'window_closed', null);
    return { active: true, pending: false, handoffs: await handToTeam(client, cv, 'window_closed', input.text) };
  }
  const decision = matchChatbot({
    text: input.text,
    answers: cv.bot_paused || cv.needs_human ? [] : await readFaq(client, cv.workspace_id, bot.id),
    previousMisses: cv.low_confidence_streak,
    paused: cv.bot_paused || cv.needs_human,
    lastHumanReplyAt: cv.last_human_reply_at,
    now: input.now,
  });
  if (decision.kind !== 'hold') {
    await client.query(`update crm.channel_conversations set low_confidence_streak = $2 where id = $1`, [cv.id, decision.lowConfidence]);
  }
  if ('reply' in decision) {
    await insert(decision.kind, null, decision.reply);
    return { active: true, pending: true, handoffs: 0 };
  }
  await insert(decision.kind, decision.reason, null);
  const handoffs = decision.kind === 'handoff' ? await handToTeam(client, cv, decision.reason, input.text) : 0;
  return { active: true, pending: false, handoffs };
}

export type SendResult = { kind: 'sent'; providerId: string } | { kind: 'failed' | 'uncertain' };

/** Sends only with the connected client's credentials, never with an app-wide fallback. */
export async function sendWhatsappText(input: {
  phoneNumberId: string; contact: string; credentials: string | null; body: string;
}, fetcher: typeof fetch = fetch): Promise<SendResult> {
  if (!input.credentials || !/^\d+$/.test(input.phoneNumberId) || !/^\d+$/.test(input.contact)) return { kind: 'failed' };
  let token: string;
  try { token = openSecret(input.credentials); } catch { return { kind: 'failed' }; }
  if (!token) return { kind: 'failed' };
  try {
    const response = await fetcher(`${graphBase()}/${input.phoneNumberId}/messages`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: input.contact, type: 'text', text: { body: input.body, preview_url: false } }),
    });
    if (!response.ok) return { kind: response.status >= 500 ? 'uncertain' : 'failed' };
    const result = await response.json() as { messages?: { id?: unknown }[] };
    const id = result.messages?.[0]?.id;
    return typeof id === 'string' && id ? { kind: 'sent', providerId: id } : { kind: 'uncertain' };
  } catch { return { kind: 'uncertain' }; }
}

export async function logWhatsappOutbound(client: PoolClient, cv: ConversationState, input: {
  providerId: string; body: string; human: boolean;
}) {
  await client.query(
    `insert into crm.channel_messages (id, workspace_id, channel_account_id, conversation_id, direction, external_id,
       external_contact, author_name, kind, body, status, sent_at)
     values ($1, $2, $3, $4, 'out', $5, $6, $7, 'text', $8, 'sent', now())
     on conflict (channel_account_id, external_id) do nothing`,
    [randomUUID(), cv.workspace_id, cv.channel_account_id, cv.id, input.providerId, cv.external_contact,
      input.human ? 'Staff' : 'Chatbot', input.body],
  );
  await client.query(`update crm.channel_conversations set last_outbound_at = now(), updated_at = now(),
       last_human_reply_at = case when $2 then now() else last_human_reply_at end,
       bot_paused = bot_paused or $2 where id = $1`, [cv.id, input.human]);
}

/** Commit the send claim before touching the provider. A replay never re-sends an ambiguous request. */
export async function dispatchChatbotReply(messageId: string, fetcher: typeof fetch = fetch, clock = () => new Date()): Promise<number> {
  const claimed = await getDbPool().query(
    `update crm.chatbot_decisions set delivery = 'uncertain' where inbound_message_id = $1 and delivery = 'pending'`, [messageId],
  );
  if (!claimed.rowCount) return 0;
  return chatbotTransaction(async (client) => {
    type Dispatch = ConversationState & { bot_enabled: boolean; account_status: string; external_key: string;
      credentials_ciphertext: string | null; reply: string; message_body: string; received_at: Date };
    const row = (await client.query<Dispatch>(
      `select cv.*, b.enabled bot_enabled, a.status account_status, a.external_key, a.credentials_ciphertext,
              d.reply, m.body message_body, m.received_at
         from crm.chatbot_decisions d
         join crm.chatbots b on (b.workspace_id, b.channel_account_id, b.id) = (d.workspace_id, d.channel_account_id, d.bot_id)
         join crm.channel_accounts a on (a.workspace_id, a.id) = (b.workspace_id, b.channel_account_id)
         join crm.channel_messages m on (m.workspace_id, m.channel_account_id, m.id) = (d.workspace_id, d.channel_account_id, d.inbound_message_id)
         join crm.channel_conversations cv on (cv.workspace_id, cv.channel_account_id, cv.id) = (m.workspace_id, m.channel_account_id, m.conversation_id)
        where d.inbound_message_id = $1 and a.channel = 'whatsapp'
        for no key update of cv, b, a`, [messageId],
    )).rows[0];
    if (!row) return 0;
    const setDelivery = (delivery: string, reason: string | null = null) => client.query(
      `update crm.chatbot_decisions set delivery = $2, reason = $3 where inbound_message_id = $1`, [messageId, delivery, reason],
    );
    if (!row.bot_enabled || row.account_status !== 'connected' || row.bot_paused || row.needs_human ||
        (row.last_inbound_at && row.received_at < row.last_inbound_at)) {
      await setDelivery('none', 'suppressed_before_send');
      return 0;
    }
    if (replyMode(row.last_inbound_at, clock()) !== 'free_form') {
      await setDelivery('none', 'window_closed');
      return handToTeam(client, row, 'window_closed', row.message_body);
    }
    const result = await sendWhatsappText({ phoneNumberId: row.external_key, contact: row.external_contact,
      credentials: row.credentials_ciphertext, body: row.reply }, fetcher);
    if (result.kind === 'sent') {
      await logWhatsappOutbound(client, row, { providerId: result.providerId, body: row.reply, human: false });
      await setDelivery('sent');
      // The inbound message remains in the shared inbox, but no longer needs a staff reply.
      await client.query(`update crm.channel_messages set status = 'sent', sent_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2`, [messageId, row.workspace_id]);
      return 0;
    }
    await setDelivery(result.kind, 'delivery_failed');
    return handToTeam(client, row, 'delivery_failed', row.message_body);
  });
}
