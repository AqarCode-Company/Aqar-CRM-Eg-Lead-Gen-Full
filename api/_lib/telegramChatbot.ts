import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { AuthUser, DbApiResult } from './db.js';
import { encryptionConfigured, sealSecret } from './secretBox.js';
import { storeRoutedInbound } from './channelInbound.js';
import { chatbotTransaction, dispatchChatbotReply } from './chatbotRuntime.js';

const tokenInput = z.object({ token: z.string().trim().regex(/^\d{5,16}:[A-Za-z0-9_-]{20,120}$/) });
const uuid = z.uuid();
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
const fail = (status: number, code: string): DbApiResult => ({ status, body: { code, error: code } });

async function telegramCall<T>(token: string, method: 'getMe' | 'getWebhookInfo' | 'setWebhook', body: object, fetcher: typeof fetch): Promise<T | null> {
  try {
    const response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const payload = await response.json() as { ok?: boolean; result?: T };
    return payload.ok === true ? payload.result ?? null : null;
  } catch { return null; }
}

function webhookUrl(accountId: string): URL | null {
  try {
    const origin = new URL(process.env.APP_URL ?? '');
    if (origin.protocol !== 'https:' || origin.username || origin.password) return null;
    const callback = new URL('/api/webhooks/telegram', origin.origin);
    callback.searchParams.set('account', accountId);
    return callback;
  } catch { return null; }
}

/** UI invokes this only after the owner explicitly asks to connect that bot. */
export async function connectTelegram(user: AuthUser, payload: unknown, fetcher: typeof fetch): Promise<DbApiResult> {
  const input = tokenInput.safeParse(payload);
  if (!input.success) return fail(400, 'chatbot_invalid');
  const accountId = randomUUID();
  if (!webhookUrl(accountId) || !encryptionConfigured()) return fail(503, 'chatbot_tg_setup');
  const token = input.data.token;
  const bot = await telegramCall<{ id?: number; is_bot?: boolean; username?: string }>(token, 'getMe', {}, fetcher);
  const botId = token.split(':')[0];
  if (!bot?.is_bot || String(bot.id) !== botId) return fail(422, 'chatbot_tg_token');
  const sealed = sealSecret(token);
  const webhookSecret = randomBytes(32).toString('base64url');
  return chatbotTransaction(async (client) => {
    // Serialize concurrent attempts even before the first account row exists.
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`telegram-chatbot:${botId}`]);
    const existing = (await client.query<{ id: string; workspace_id: string }>(`select id, workspace_id from crm.channel_accounts
       where channel = 'telegram' and external_key = $1 for no key update`, [botId])).rows[0];
    if (existing && existing.workspace_id !== user.uid) return fail(409, 'chatbot_conflict');
    const url = webhookUrl(existing?.id ?? accountId);
    if (!url) return fail(503, 'chatbot_tg_setup');
    const current = await telegramCall<{ url?: string }>(token, 'getWebhookInfo', {}, fetcher);
    if (typeof current?.url !== 'string') return fail(502, 'chatbot_tg_verify');
    if (current.url && current.url !== url.href) return fail(409, 'chatbot_tg_webhook_conflict');
    const row = (await client.query<{ id: string }>(`insert into crm.channel_accounts as a
      (id, workspace_id, channel, external_key, display_name, status, credentials_ciphertext, settings)
      values ($1, $2, 'telegram', $3, $4, 'pending', $5,
        jsonb_build_object('webhook_hash', $6::text, 'onboarding_state', 'awaiting_webhook', 'verified_at', clock_timestamp()))
      on conflict (channel, external_key) do update set display_name = excluded.display_name, status = 'pending',
        credentials_ciphertext = excluded.credentials_ciphertext, settings = (a.settings - 'first_webhook_at') || excluded.settings, updated_at = now()
        where a.workspace_id = excluded.workspace_id returning id`, [existing?.id ?? accountId, user.uid, botId,
      bot.username ? `@${bot.username}`.slice(0, 120) : 'Telegram', sealed, digest(webhookSecret)])).rows[0];
    if (!row) return fail(409, 'chatbot_conflict');
    await client.query(`update crm.chatbots set enabled = false, updated_at = now() where workspace_id = $1 and channel_account_id = $2`,
      [user.uid, row.id]);
    const installed = await telegramCall<boolean>(token, 'setWebhook', { url: url.href, secret_token: webhookSecret,
      allowed_updates: ['message'], drop_pending_updates: false }, fetcher);
    if (installed !== true) {
      await client.query(`update crm.channel_accounts set status = 'restricted',
        settings = settings || jsonb_build_object('onboarding_state', 'registration_unconfirmed') where id = $1`, [row.id]);
      return fail(502, 'chatbot_tg_verify');
    }
    return { status: 200, body: { id: row.id, status: 'pending' } };
  });
}

const update = z.object({ message: z.object({ message_id: z.number().int().positive(), date: z.number().int().positive(),
  chat: z.object({ id: z.number().int().positive(), type: z.literal('private'), first_name: z.string().optional() }),
  from: z.object({ id: z.number().int().positive(), is_bot: z.literal(false) }), text: z.string().optional(),
  business_connection_id: z.string().optional(),
}).optional() });
export async function handleTelegramWebhook(input: { accountId: string; secret: string; body: unknown }, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  if (!uuid.safeParse(input.accountId).success || !/^[A-Za-z0-9_-]{43}$/.test(input.secret)) return fail(401, 'bad_webhook');
  const now = new Date();
  const inbound = await chatbotTransaction(async (client) => {
    const account = (await client.query<{ id: string; workspace_id: string; credentials_ciphertext: string | null;
      webhook_hash: string | null; status: string }>(`select id, workspace_id, credentials_ciphertext, status,
         settings->>'webhook_hash' webhook_hash from crm.channel_accounts where channel = 'telegram' and id = $1`, [input.accountId])).rows[0];
    if (!account?.webhook_hash || !/^[a-f0-9]{64}$/.test(account.webhook_hash) || !timingSafeEqual(Buffer.from(account.webhook_hash, 'hex'), Buffer.from(digest(input.secret), 'hex'))) return { authorized: false } as const;
    const parsed = update.safeParse(input.body);
    const message = parsed.success ? parsed.data.message : undefined;
    if (!message || message.business_connection_id || message.chat.id !== message.from.id || !['pending', 'connected'].includes(account.status)) return { authorized: true } as const;
    const ts = new Date(message.date * 1000);
    if (!Number.isFinite(ts.getTime()) || ts > now) return { authorized: true } as const;
    await client.query(`update crm.channel_accounts set status = 'connected', updated_at = now(),
        settings = settings || jsonb_build_object('onboarding_state', 'connected', 'first_webhook_at', now())
      where id = $1 and status = 'pending' and settings->>'webhook_hash' = $2 and settings->>'onboarding_state' = 'awaiting_webhook'
        and $3::timestamptz >= date_trunc('second', (settings->>'verified_at')::timestamptz)`, [account.id, account.webhook_hash, ts]);
    const result = await storeRoutedInbound(client, account, { providerId: `${message.chat.id}:${message.message_id}`,
      externalContact: String(message.chat.id), displayName: message.chat.first_name?.slice(0, 120) ?? null,
      kind: message.text ? 'text' : 'attachment', text: message.text ?? '', timestamp: ts, raw: input.body }, now, false);
    return { authorized: true, result } as const;
  });
  if (!inbound.authorized) return fail(401, 'bad_webhook');
  const result = inbound.result;
  const pending = result?.duplicate ? result.pendingId : result?.pending ? result.messageId : undefined;
  if (pending) await dispatchChatbotReply(pending, fetcher);
  return { status: 200, body: { received: true } };
}
