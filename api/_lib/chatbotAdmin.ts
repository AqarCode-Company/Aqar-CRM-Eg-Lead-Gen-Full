import { connectWhatsapp } from './whatsappOnboarding.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { matchChatbot, questionKey } from './chatbotMatcher.js';
import { forbiddenClaim, replyMode } from './channelPolicy.js';
import { chatbotTransaction, handToTeam, logWhatsappOutbound, readFaq, sendWhatsappText, type ConversationState } from './chatbotRuntime.js';

const channelType = z.enum(['whatsapp', 'messenger', 'instagram', 'telegram']);
const id = z.string().trim().min(1).max(100);
const botInput = z.object({ id: id.optional(), name: z.string().trim().min(1).max(80), channel: channelType,
  accountId: id.nullable(), enabled: z.boolean() });
const answerInput = z.object({ botId: id, id: id.optional(), question: z.string().trim().min(1).max(200), answer: z.string().trim().min(1).max(1000) });
const testInput = z.object({ botId: id, text: z.string().trim().min(1).max(4000), previousMisses: z.number().int().min(0).max(1).default(0) });
const staffInput = z.object({ botId: id, conversationId: id, requestId: z.uuid(), text: z.string().trim().min(1).max(1000) });
const conInput = z.object({ botId: id, conversationId: id });
const ok = (body: unknown): DbApiResult => ({ status: 200, body });
const denied = (status: number, code: string): DbApiResult => ({ status, body: { code, error: code } });
const bad = () => denied(400, 'chatbot_invalid');
const missing = () => denied(404, 'chatbot_missing');
const conflict = () => denied(409, 'chatbot_conflict');
const isUniqueViolation = (e: unknown) => e instanceof Error && 'code' in e && e.code === '23505';

async function requireBot(client: Pick<PoolClient, 'query'>, workspaceId: string, botId: string, lock = false) {
  return (await client.query<{ id: string; channel_account_id: string | null; channel: z.infer<typeof channelType> }>(
    `select id, channel_account_id, channel from crm.chatbots where workspace_id = $1 and id = $2${lock ? ' for no key update' : ''}`,
    [workspaceId, botId],
  )).rows[0];
}

export async function handleChatbotAction(user: AuthUser, action: string, payload: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const workspaceId = user.uid;
  const pool = getDbPool();
  if (action === 'chatbot-whatsapp-connect') return connectWhatsapp(user, payload, fetcher);
  if (action === 'chatbot-list') {
    const bots = await pool.query(`select id, channel, name, channel_account_id, enabled from crm.chatbots
      where workspace_id = $1 order by channel, name, id`, [workspaceId]);
    const accounts = await pool.query(`select id, channel, display_name, status, settings->>'onboarding_state' as onboarding_state,
      settings->>'display_number' as display_number from crm.channel_accounts
      where workspace_id = $1 order by channel, display_name, id`, [workspaceId]);
    return ok({ bots: bots.rows, accounts: accounts.rows });
  }
  if (action === 'chatbot-save') {
    const parsed = botInput.safeParse(payload);
    if (!parsed.success) return bad();
    const v = parsed.data;
    try {
      return await chatbotTransaction(async (client) => {
        const found = v.id ? await requireBot(client, workspaceId, v.id, true) : undefined;
        if (v.id && !found) return missing();
        if (found && (found.channel !== v.channel || (found.channel_account_id && found.channel_account_id !== v.accountId))) return conflict();
        const account = v.accountId ? (await client.query<{ status: string; has_token: boolean }>(
          `select status, credentials_ciphertext is not null as has_token from crm.channel_accounts
            where workspace_id = $1 and channel = $2 and id = $3`, [workspaceId, v.channel, v.accountId],
        )).rows[0] : null;
        if (v.accountId && !account) return missing();
        if (v.enabled && (v.channel !== 'whatsapp' || account?.status !== 'connected' || !account.has_token)) {
          return denied(409, 'chatbot_channel_unavailable');
        }
        if (v.enabled && (!v.id || !(await readFaq(client, workspaceId, v.id)).length)) return denied(409, 'chatbot_no_answers');
        const botId = v.id ?? randomUUID();
        if (found) await client.query(`update crm.chatbots set name = $3, channel_account_id = $4, enabled = $5, updated_at = now()
          where workspace_id = $1 and id = $2`, [workspaceId, botId, v.name, v.accountId, v.enabled]);
        else await client.query(`insert into crm.chatbots (workspace_id, id, name, channel, channel_account_id, enabled)
          values ($1, $2, $3, $4, $5, $6)`, [workspaceId, botId, v.name, v.channel, v.accountId, v.enabled]);
        return ok({ id: botId });
      });
    } catch (error) { if (isUniqueViolation(error)) return conflict(); throw error; }
  }
  if (action === 'chatbot-answer-save') {
    const parsed = answerInput.safeParse(payload);
    if (!parsed.success) return bad();
    const v = parsed.data;
    const key = questionKey(v.question);
    if (!key) return bad();
    if (forbiddenClaim(v.answer)) return denied(400, 'chatbot_forbidden_claim');
    try {
      return await chatbotTransaction(async (client) => {
        if (!(await requireBot(client, workspaceId, v.botId, true))) return missing();
        const answerId = v.id ?? randomUUID();
        if (v.id) {
          const result = await client.query(`update crm.chatbot_answers set question = $4, question_key = $5, answer = $6
            where workspace_id = $1 and bot_id = $2 and id = $3`, [workspaceId, v.botId, answerId, v.question, key, v.answer]);
          if (!result.rowCount) return missing();
        } else {
          const { rows } = await client.query<{ n: number }>(`select count(*)::int n from crm.chatbot_answers where workspace_id = $1 and bot_id = $2`, [workspaceId, v.botId]);
          if (rows[0].n >= 200) return denied(409, 'chatbot_answers_limit');
          await client.query(`insert into crm.chatbot_answers (workspace_id, bot_id, id, question, question_key, answer)
            values ($1, $2, $3, $4, $5, $6)`, [workspaceId, v.botId, answerId, v.question, key, v.answer]);
        }
        return ok({ id: answerId });
      });
    } catch (error) { if (isUniqueViolation(error)) return conflict(); throw error; }
  }
  if (action === 'chatbot-answer-delete') {
    const parsed = z.object({ botId: id, id }).safeParse(payload);
    if (!parsed.success) return bad();
    return chatbotTransaction(async (client) => {
      const { botId, id: answerId } = parsed.data;
      if (!(await requireBot(client, workspaceId, botId, true))) return missing();
      const deleted = await client.query(`delete from crm.chatbot_answers where workspace_id = $1 and bot_id = $2 and id = $3`, [workspaceId, botId, answerId]);
      if (!deleted.rowCount) return missing();
      await client.query(`update crm.chatbots b set enabled = false, updated_at = now() where b.workspace_id = $1 and b.id = $2
        and b.enabled and not exists (select 1 from crm.chatbot_answers a where (a.workspace_id, a.bot_id) = (b.workspace_id, b.id))`, [workspaceId, botId]);
      return ok({ deleted: true });
    });
  }
  if (action === 'chatbot-test') {
    const parsed = testInput.safeParse(payload);
    if (!parsed.success) return bad();
    const { botId, text, previousMisses } = parsed.data;
    if (!(await requireBot(pool, workspaceId, botId))) return missing();
    return ok({ decision: matchChatbot({ text, previousMisses, answers: await readFaq(pool, workspaceId, botId), now: new Date() }) });
  }
  if (action === 'chatbot-details') {
    const parsed = z.object({ botId: id }).safeParse(payload);
    if (!parsed.success) return bad();
    const { botId } = parsed.data;
    const bot = await requireBot(pool, workspaceId, botId);
    if (!bot) return missing();
    const conversations = await pool.query(`select cv.id, cv.display_name, cv.external_contact, cv.needs_human,
       cv.bot_paused, cv.window_expires_at, cv.updated_at, h.reason
      from crm.channel_conversations cv left join lateral (
        select reason from crm.channel_handoffs where workspace_id = cv.workspace_id and conversation_id = cv.id
          and resolved_at is null order by created_at desc limit 1
      ) h on true where cv.workspace_id = $1 and cv.channel_account_id = $2
      order by cv.needs_human desc, cv.updated_at desc, cv.id limit 50`, [workspaceId, bot.channel_account_id]);
    return ok({ answers: await readFaq(pool, workspaceId, botId), conversations: conversations.rows });
  }
  if (action === 'chatbot-thread') {
    const parsed = conInput.safeParse(payload);
    if (!parsed.success) return bad();
    const { botId, conversationId } = parsed.data;
    const bot = await requireBot(pool, workspaceId, botId);
    if (!bot) return missing();
    const messages = await pool.query(`select m.id, m.direction, m.kind, m.body, m.received_at, m.delivery_status,
      d.decision, d.reason, d.delivery from crm.channel_conversations cv
      join crm.channel_messages m on (m.workspace_id, m.channel_account_id, m.conversation_id) = (cv.workspace_id, cv.channel_account_id, cv.id)
      left join crm.chatbot_decisions d on (d.workspace_id, d.bot_id, d.inbound_message_id) = (m.workspace_id, $3, m.id)
      where cv.workspace_id = $1 and cv.channel_account_id = $2 and cv.id = $4
      order by m.received_at desc, m.created_at desc, m.id desc limit 100`, [workspaceId, bot.channel_account_id, botId, conversationId]);
    return ok({ messages: messages.rows.reverse() });
  }
  if (action === 'chatbot-resume') {
    const parsed = conInput.safeParse(payload);
    if (!parsed.success) return bad();
    const { botId, conversationId } = parsed.data;
    return chatbotTransaction(async (client) => {
      const bot = await requireBot(client, workspaceId, botId);
      if (!bot?.channel_account_id) return missing();
      const result = await client.query(`update crm.channel_conversations set bot_paused = false, needs_human = false,
        last_human_reply_at = null, low_confidence_streak = 0, updated_at = now()
        where workspace_id = $1 and channel_account_id = $2 and id = $3`, [workspaceId, bot.channel_account_id, conversationId]);
      if (!result.rowCount) return missing();
      await client.query(`update crm.channel_handoffs set resolved_at = now()
        where workspace_id = $1 and conversation_id = $2 and resolved_at is null`, [workspaceId, conversationId]);
      return ok({ resumed: true });
    });
  }
  if (action === 'chatbot-staff-send') {
    const parsed = staffInput.safeParse(payload);
    if (!parsed.success) return bad();
    const { botId, conversationId, requestId, text } = parsed.data;
    const owned = await requireBot(pool, workspaceId, botId);
    if (!owned?.channel_account_id || owned.channel !== 'whatsapp') return missing();
    const claim = await pool.query(`insert into crm.chatbot_staff_sends (workspace_id, conversation_id, request_id)
      select $1, cv.id, $4 from crm.channel_conversations cv
      where cv.workspace_id = $1 and cv.channel_account_id = $2 and cv.id = $3
      on conflict (workspace_id, request_id) do nothing`, [workspaceId, owned.channel_account_id, conversationId, requestId]);
    if (!claim.rowCount) {
      const previous = (await pool.query<{ outcome: string }>(`select outcome from crm.chatbot_staff_sends
        where workspace_id = $1 and conversation_id = $2 and request_id = $3`, [workspaceId, conversationId, requestId])).rows[0];
      return previous?.outcome === 'sent' ? ok({ sent: true }) : denied(409, 'chatbot_send_already_attempted');
    }
    return chatbotTransaction(async (client) => {
      type StaffRow = ConversationState & { status: string; external_key: string; credentials_ciphertext: string | null };
      const row = (await client.query<StaffRow>(`select cv.*, a.status, a.external_key, a.credentials_ciphertext
        from crm.channel_conversations cv join crm.channel_accounts a on (a.workspace_id, a.id) = (cv.workspace_id, cv.channel_account_id)
        where cv.workspace_id = $1 and cv.channel_account_id = $2 and cv.id = $3 and a.channel = 'whatsapp' for no key update of cv, a`,
      [workspaceId, owned.channel_account_id, conversationId])).rows[0];
      const finish = (outcome: string) => client.query(`update crm.chatbot_staff_sends set outcome = $3 where workspace_id = $1 and request_id = $2`,
        [workspaceId, requestId, outcome]);
      if (!row || row.status !== 'connected' || replyMode(row.last_inbound_at) !== 'free_form') {
        await finish('failed');
        return denied(409, 'chatbot_channel_unavailable');
      }
      const result = await sendWhatsappText({ phoneNumberId: row.external_key, contact: row.external_contact,
        credentials: row.credentials_ciphertext, body: text }, fetcher);
      await finish(result.kind);
      if (result.kind !== 'sent') {
        await handToTeam(client, row, 'delivery_failed', 'Staff reply could not be confirmed.');
        return denied(502, result.kind === 'uncertain' ? 'chatbot_send_uncertain' : 'chatbot_send_failed');
      }
      await logWhatsappOutbound(client, row, { providerId: result.providerId, body: text, human: true });
      return ok({ sent: true });
    });
  }
  return missing();
}
