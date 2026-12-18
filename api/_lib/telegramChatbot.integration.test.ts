import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbPool, getDbPool } from './db.js';
import { handleChatbotAction } from './chatbotAdmin.js';
import { handleTelegramWebhook } from './telegramChatbot.js';

const db = process.env.TEST_DATABASE_URL;
describe.skipIf(!db)('Telegram bot connection and private messages', () => {
  const ref = randomUUID();
  const user = { uid: `tg-${ref}`, email: null, emailVerified: true };
  const other = { ...user, uid: `other-${ref}` };
  const botId = randomBytes(5).readUIntBE(0, 5) + 2_000_000_000_000;
  const token = `${botId}:fixture_token_${ref}`;
  let accountId = '';
  let secret = '';
  let providerUrl = 'https://other.example.invalid/telegram';
  const provider = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe('api.telegram.org');
    const method = url.pathname.split('/').at(-1);
    if (method === 'getMe') return Response.json({ ok: true, result: { id: botId, username: 'TestFixtureBot', is_bot: true } });
    if (method === 'getWebhookInfo') return Response.json({ ok: true, result: { url: providerUrl } });
    if (method === 'setWebhook') {
      const payload = JSON.parse(String(init?.body));
      expect(payload).toMatchObject({ allowed_updates: ['message'], drop_pending_updates: false });
      providerUrl = payload.url;
      secret = payload.secret_token;
      return Response.json({ ok: true, result: true });
    }
    if (method === 'sendMessage') return Response.json({ ok: true, result: { message_id: 100 } });
    throw new Error('Unexpected provider operation');
  });
  const admin = (action: string, payload: unknown, owner = user) => handleChatbotAction(owner, `chatbot-${action}`, payload, provider);
  const message = (id: number, values: { secret?: string; chatType?: string; text?: string } = {}) => handleTelegramWebhook({ accountId, secret: values.secret ?? secret,
    body: { message: { message_id: id, date: Math.floor(Date.now() / 1000), chat: { type: values.chatType ?? 'private', id: 5678 },
      from: { id: 5678, is_bot: false }, text: values.text ?? 'Do you build websites?' } } }, provider);
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', db); vi.stubEnv('APP_URL', 'https://crm.example.invalid');
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    await getDbPool().query('insert into crm.workspaces (id, owner_id) values ($1,$1),($2,$2)', [user.uid, other.uid]);
  });
  afterAll(async () => {
    await getDbPool().query('delete from crm.workspaces where id = any($1)', [[user.uid, other.uid]]);
    await closeDbPool(); vi.unstubAllEnvs();
  });
  it('won’t replace another service’s webhook, and links the bot only to its own tenant', async () => {
    expect((await admin('telegram-connect', { token })).body).toMatchObject({ code: 'chatbot_tg_webhook_conflict' });
    expect(provider.mock.calls.some(([url]) => String(url).endsWith('/setWebhook'))).toBe(false);
    providerUrl = '';
    const response = await admin('telegram-connect', { token });
    expect(response.body).toMatchObject({ status: 'pending' });
    accountId = (response.body as { id: string }).id;
    expect(new URL(providerUrl).searchParams.get('account')).toBe(accountId);
    expect(JSON.stringify(response)).not.toContain(secret);
    expect(JSON.stringify(response)).not.toContain(token);
    expect((await admin('telegram-connect', { token }, other)).status).toBe(409);
  });
  it('authenticates private callbacks, rejects groups, logs replies and dedupes retries', async () => {
    const config = { channel: 'telegram', name: 'Telegram bot', accountId, enabled: false };
    const bot = (await admin('save', config)).body as { id: string };
    await admin('answer-save', { botId: bot.id, question: 'Do you build websites?', answer: 'Yes, for businesses.' });
    expect((await message(1, { secret: 'x'.repeat(43) })).status).toBe(401);
    expect((await message(2, { chatType: 'group' })).status).toBe(200);
    expect((await admin('save', { ...config, id: bot.id, enabled: true })).status).toBe(409);
    expect((await message(3)).status).toBe(200);
    expect((await admin('save', { ...config, id: bot.id, enabled: true })).status).toBe(200);
    provider.mockClear();
    await Promise.all([message(4), message(4)]);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(provider.mock.calls[0][1]?.body))).toMatchObject({ chat_id: '5678', text: 'Yes, for businesses.' });
    const thread = (await getDbPool().query(`select id, window_expires_at from crm.channel_conversations where channel_account_id = $1`, [accountId])).rows[0];
    expect(thread.window_expires_at).toBeNull();
    expect((await admin('thread', { botId: bot.id, conversationId: thread.id })).body).toMatchObject({ messages: [
      { direction: 'in' }, { direction: 'in', delivery: 'sent' }, { direction: 'out', body: 'Yes, for businesses.' },
    ] });
  });
});
