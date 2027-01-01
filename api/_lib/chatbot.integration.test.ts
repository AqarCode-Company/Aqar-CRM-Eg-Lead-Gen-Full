import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbPool, getDbPool, type AuthUser } from './db.js';
import { handleChatbotAction } from './chatbotAdmin.js';
import { handleMetaWebhook } from './socialWebhooks.js';
import { sealSecret } from './secretBox.js';
import { dispatchChatbotReply } from './chatbotRuntime.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('tenant chatbot through the real signed webhook and PostgreSQL', () => {
  const unique = randomUUID();
  const user = { uid: `bot-test-${unique}`, email: null, emailVerified: true } as const;
  const other = { ...user, uid: `other-${unique}` } as const;
  const accountId = `account-${unique}`;
  const otherAcc = `other-account-${unique}`;
  const phone = String(randomBytes(5).readUIntBE(0, 5) + 1_000_000_000_000);
  const secret = `signed-test-${unique}`;
  const ask = 'What do you build?';
  const approved = 'We build business websites.';
  const contact = '15555552006';
  let botId = '';
  let calls: ReturnType<typeof vi.fn<typeof fetch>>;

  function admin(action: string, body: unknown, who: AuthUser = user) {
    return handleChatbotAction(who, `chatbot-${action}`, body, calls);
  }
  function inbound(id: string, text: string, person = contact, age = 1000, valid = true) {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
      metadata: { phone_number_id: phone }, messages: [{ id, from: person,
        timestamp: String(Math.floor((Date.now() - age) / 1000)), type: 'text', text: { body: text } }],
    } }] }] });
    const hash = createHmac('sha256', valid ? secret : 'wrong').update(body).digest('hex');
    return handleMetaWebhook({ method: 'POST', query: {}, rawBody: body, headers: { 'x-hub-signature-256': `sha256=${hash}` } }, calls);
  }
  async function con(person: string) {
    return (await getDbPool().query<{ id: string; needs_human: boolean; bot_paused: boolean }>(
      `select id, needs_human, bot_paused from crm.channel_conversations where workspace_id = $1 and channel_account_id = $2 and external_contact = $3`,
      [user.uid, accountId, person],
    )).rows[0];
  }
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('META_APP_SECRET', secret);
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    calls = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ messages: [{ id: `out-${randomUUID()}` }] }));
    await getDbPool().query(`insert into crm.workspaces (id, owner_id) values ($1, $1), ($2, $2)`, [user.uid, other.uid]);
    await getDbPool().query(`insert into crm.channel_accounts (id, workspace_id, channel, external_key, status, credentials_ciphertext)
      values ($1, $2, 'whatsapp', $3, 'connected', $4), ($5, $6, 'whatsapp', $7, 'connected', $8)`,
    [accountId, user.uid, phone, sealSecret('demo-a-fixture'), otherAcc, other.uid, `${phone}2`, sealSecret('demo-b-fixture')]);
    const draft = await admin('save', { name: 'Site FAQ', channel: 'whatsapp', accountId: null, enabled: false });
    expect(draft.status).toBe(200);
    botId = (draft.body as { id: string }).id;
  });
  afterAll(async () => {
    await getDbPool().query('delete from crm.workspaces where id = any($1)', [[user.uid, other.uid]]);
    await closeDbPool();
    vi.unstubAllEnvs();
  });
  it('rejects a handoff linked to a conversation in another workspace', async () => {
    const conversationId = randomUUID();
    await getDbPool().query(
      `insert into crm.channel_conversations (id, workspace_id, channel_account_id, external_contact)
       values ($1,$2,$3,$4)`,
      [conversationId, user.uid, accountId, `handoff-contact-${unique}`],
    );
    await expect(getDbPool().query(
      `insert into crm.channel_handoffs (id, workspace_id, conversation_id, reason, detail)
       values ($1,$2,$3,'manual','cross-workspace fixture')`,
      [randomUUID(), other.uid, conversationId],
    )).rejects.toMatchObject({ code: '23503' });
  });

  it('tests a draft without connecting, emits no message, and isolates tenants', async () => {
    expect((await admin('answer-save', { botId, question: ask, answer: approved })).status).toBe(200);
    expect((await admin('test', { botId, text: ask })).body).toMatchObject({ decision: { reply: approved } });
    expect((await admin('test', { botId, text: ask }, other)).status).toBe(404);
    expect((await admin('answer-save', { botId, question: ask, answer: 'Foreign reply.' }, other)).status).toBe(404);
    expect((await admin('save', { id: botId, name: 'Site FAQ', accountId: otherAcc, channel: 'whatsapp', enabled: false })).status).toBe(404);
    await expect(getDbPool().query(`update crm.chatbots set channel_account_id = $1 where id = $2`, [otherAcc, botId])).rejects.toMatchObject({ code: '23503' });
    expect((await admin('save', { name: 'Telegram', accountId: null, channel: 'telegram', enabled: true })).status).toBe(409);
    expect(calls).not.toHaveBeenCalled();
    expect((await admin('save', { id: botId, name: 'Site FAQ', accountId, channel: 'whatsapp', enabled: true })).status).toBe(200);
  });
  it('does not allow another workspace to delete a bot answer', async () => {
    const saved = await admin('answer-save', { botId, question: 'Delete scope question', answer: 'Scoped answer.' });
    expect(saved.status).toBe(200);
    const answerId = (saved.body as { id: string }).id;

    expect((await admin('answer-delete', { botId, id: answerId }, other)).status).toBe(404);
    expect((await admin('answer-delete', { botId, id: answerId })).status).toBe(200);
  });

  it('checks signatures and replies using only the right account, exactly once for concurrent replays', async () => {
    expect((await inbound('tampered', ask, contact, 1000, false)).status).toBe(401);
    expect(await con(contact)).toBeUndefined();
    const pair = await Promise.all([inbound('one', ask), inbound('one', ask)]);
    expect(pair.map((r) => r.status)).toEqual([200, 200]);
    expect(calls).toHaveBeenCalledTimes(1);
    const [url, args] = calls.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/${phone}/messages$`));
    expect(args?.headers).toMatchObject({ Authorization: 'Bearer demo-a-fixture' });
    expect(JSON.parse(String(args?.body))).toMatchObject({ to: contact, type: 'text', text: { body: approved } });
    const cv = await con(contact);
    expect((await admin('thread', { botId, conversationId: cv.id })).body).toMatchObject({ messages: [
      { direction: 'in', decision: 'answer', delivery: 'sent' }, { direction: 'out', body: approved },
    ] });
    expect((await admin('thread', { botId, conversationId: cv.id }, other)).status).toBe(404);
  });
  it('hands off pricing, mutes automation, allows one staff send, then resumes', async () => {
    calls.mockClear();
    await inbound('quote', 'What is the price?');
    await inbound('paused', ask);
    const cv = await con(contact);
    expect(cv).toMatchObject({ bot_paused: true, needs_human: true });
    expect(calls).not.toHaveBeenCalled();
    const body = { botId, conversationId: cv.id, requestId: randomUUID(), text: 'Staff will get back to you.' };
    expect((await admin('staff-send', body, other)).status).toBe(404);
    expect((await admin('staff-send', body)).status).toBe(200);
    expect((await admin('staff-send', body)).status).toBe(200);
    expect(calls).toHaveBeenCalledTimes(1);
    expect((await con(contact)).bot_paused).toBe(true);
    expect((await admin('resume', { botId, conversationId: cv.id })).status).toBe(200);
    expect((await con(contact)).needs_human).toBe(false);
    await inbound('resumed', ask);
    expect(calls).toHaveBeenCalledTimes(2);
  });
  it('does not claim a foreign-workspace decision attached to an owned inbound message', async () => {
    calls.mockClear();
    const pool = getDbPool();
    const messageId = randomUUID();
    const conversationId = randomUUID();
    const foreignBotId = randomUUID();
    const externalContact = `legacy-contact-${unique}`;

    await pool.query(
      `insert into crm.channel_conversations (id, workspace_id, channel_account_id, external_contact)
       values ($1,$2,$3,$4)`,
      [conversationId, user.uid, accountId, externalContact],
    );
    await pool.query(
      `insert into crm.channel_messages
         (id, workspace_id, channel_account_id, conversation_id, direction, external_id, external_contact, kind, body)
       values ($1,$2,$3,$4,'in',$5,$6,'text','owned inbound fixture')`,
      [messageId, user.uid, accountId, conversationId, `external-${messageId}`, externalContact],
    );
    await pool.query(
      `insert into crm.chatbots (id, workspace_id, channel, channel_account_id, name, enabled)
       values ($1,$2,'whatsapp',$3,'Foreign fixture bot',false)`,
      [foreignBotId, other.uid, otherAcc],
    );

    const constraint = (await pool.query<{ conname: string }>(
      `select conname from pg_constraint
        where conrelid = 'crm.chatbot_decisions'::regclass and contype = 'f'
          and pg_get_constraintdef(oid) like '%channel_messages%'`,
    )).rows[0]?.conname;
    expect(constraint).toBeTruthy();
    const quotedConstraint = `"${constraint!.replace(/"/g, '""')}"`;
    await pool.query(`alter table crm.chatbot_decisions drop constraint ${quotedConstraint}`);
    try {
      await pool.query(
        `insert into crm.chatbot_decisions
           (inbound_message_id, workspace_id, channel_account_id, bot_id, decision, reply, delivery)
         values ($1,$2,$3,$4,'answer','FOREIGN-PRIVATE-REPLY','pending')`,
        [messageId, other.uid, otherAcc, foreignBotId],
      );
    } finally {
      await pool.query(
        `alter table crm.chatbot_decisions add constraint ${quotedConstraint}
         foreign key (workspace_id, channel_account_id, inbound_message_id)
         references crm.channel_messages (workspace_id, channel_account_id, id)
         on delete cascade not valid`,
      );
    }

    expect(await dispatchChatbotReply(messageId, calls)).toBe(0);
    expect(calls).not.toHaveBeenCalled();
    const decision = await pool.query(
      'select workspace_id, delivery, reply from crm.chatbot_decisions where inbound_message_id = $1',
      [messageId],
    );
    expect(decision.rows).toEqual([{
      workspace_id: other.uid,
      delivery: 'pending',
      reply: 'FOREIGN-PRIVATE-REPLY',
    }]);
  });

  it('handles misses, expired windows and uncertain deliveries without an unsafe retry', async () => {
    calls.mockClear();
    const missed = '15555552007';
    await inbound('miss1', 'Unknown question.', missed);
    await inbound('miss2', 'Another unknown question.', missed);
    expect((await con(missed)).needs_human).toBe(true);
    expect(calls).toHaveBeenCalledTimes(1);
    const expired = '15555552008';
    await inbound('expired', ask, expired, 25 * 3600000);
    const oldCv = await con(expired);
    expect(oldCv.needs_human).toBe(true);
    expect((await admin('staff-send', { botId, conversationId: oldCv.id, requestId: randomUUID(), text: 'Do not send' })).status).toBe(409);
    expect(calls).toHaveBeenCalledTimes(1);
    calls.mockRejectedValueOnce(new Error('fixture timeout'));
    const uncertain = '15555552009';
    await inbound('uncertain', ask, uncertain);
    await inbound('uncertain', ask, uncertain);
    expect((await con(uncertain)).needs_human).toBe(true);
    expect(calls).toHaveBeenCalledTimes(2);
  });
});
