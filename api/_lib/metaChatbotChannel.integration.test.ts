import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDbPool, closeDbPool } from './db.js';
import { handleChatbotAction } from './chatbotAdmin.js';
import { handleMetaWebhook } from './socialWebhooks.js';
import { sealSecret } from './secretBox.js';

const db = process.env.TEST_DATABASE_URL;
describe.skipIf(!db)('Meta DM chatbot routing and inbox identity', () => {
  const key = randomUUID();
  const user = { uid: `meta-${key}`, email: null, emailVerified: true };
  const other = { ...user, uid: `other-${key}` };
  const igSocial = `ig-${key}`;
  const pageSocial = `page-${key}`;
  const ids = Array.from({ length: 3 }, () => String(randomBytes(5).readUIntBE(0, 5) + 5_000_000_000_000));
  const [igId, pageId, guest] = ids;
  const scopes = ['pages_messaging', 'instagram_manage_messages'];
  const secret = `meta-fixture-${key}`;
  const faq = 'What do you build?';
  const answer = 'We build websites.';
  const provider = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ message_id: `out-${randomUUID()}` }));
  const admin = (action: string, payload: unknown, owner = user) => handleChatbotAction(owner, `chatbot-${action}`, payload, provider);
  let igChannel = '';
  const signedDm = (object: 'instagram' | 'page', incomingId?: string, args: { echo?: boolean; recipient?: string; age?: number } = {}) => {
    const dest = object === 'instagram' ? igId : pageId;
    const rawBody = JSON.stringify({ object, entry: [{ id: dest, messaging: [{ sender: { id: guest },
      recipient: { id: args.recipient ?? dest }, timestamp: Date.now() - (args.age ?? 0), message: { mid: incomingId, text: faq, is_echo: args.echo } }] }] });
    return handleMetaWebhook({ method: 'POST', query: {}, rawBody, headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}` } }, provider);
  };
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', db); vi.stubEnv('META_APP_SECRET', secret); vi.stubEnv('META_VERIFY_TOKEN', 'fixture');
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    await getDbPool().query('insert into crm.workspaces (id, owner_id) values ($1,$1),($2,$2)', [user.uid, other.uid]);
    await getDbPool().query(`insert into crm.social_accounts (id, workspace_id, platform, external_id, page_id, status, token_ciphertext, scopes)
      values ($1,$2,'instagram_business',$3,$4,'connected',$5,$6),($7,$2,'facebook_page',$4,null,'connected',$5,$6)`,
    [igSocial, user.uid, igId, pageId, sealSecret('page-token-fixture'), scopes, pageSocial]);
  });
  afterAll(async () => {
    await getDbPool().query('delete from crm.workspaces where id = any($1)', [[user.uid, other.uid]]);
    await closeDbPool(); vi.unstubAllEnvs();
  });
  it('links a scoped existing account without duplicating its token, authenticates the correct signed DM, and sends on each transport', async () => {
    expect((await admin('meta-link', { channel: 'instagram', socialAccountId: igSocial }, other)).status).toBe(404);
    for (const row of [{ channel: 'instagram', social: igSocial, object: 'instagram', recipient: igId },
      { channel: 'messenger', social: pageSocial, object: 'page', recipient: pageId }] as const) {
      const linked = await admin('meta-link', { channel: row.channel, socialAccountId: row.social });
      expect(linked.body).toMatchObject({ status: 'pending' });
      const accountId = (linked.body as { id: string }).id;
      if (row.channel === 'instagram') igChannel = accountId;
      const channel = (await getDbPool().query('select social_account_id, credentials_ciphertext from crm.channel_accounts where id = $1', [accountId])).rows[0];
      expect(channel).toMatchObject({ social_account_id: row.social, credentials_ciphertext: null });
      const config = { channel: row.channel, name: `Test ${row.channel}`, accountId, enabled: false };
      const bot = (await admin('save', config)).body as { id: string };
      await admin('answer-save', { botId: bot.id, question: faq, answer });
      expect((await admin('save', { ...config, id: bot.id, enabled: true })).status).toBe(409);
      await signedDm(row.object, 'bad-route', { recipient: guest });
      await signedDm(row.object, 'echo', { echo: true });
      expect((await admin('save', { ...config, id: bot.id, enabled: true })).status).toBe(409);
      await signedDm(row.object, 'first-real');
      expect((await admin('save', { ...config, id: bot.id, enabled: true })).status).toBe(200);
      provider.mockClear();
      await signedDm(row.object, 'should-send');
      await signedDm(row.object, 'should-send');
      expect(provider).toHaveBeenCalledTimes(1);
      const [url, init] = provider.mock.calls[0];
      expect(String(url)).toMatch(new RegExp(`/${pageId}/messages$`));
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer page-token-fixture');
      const payload = JSON.parse(String(init?.body));
      expect(payload).toMatchObject({ recipient: { id: guest }, message: { text: answer } });
      expect(payload.messaging_type).toBe(row.channel === 'messenger' ? 'RESPONSE' : undefined);
    }
  });
  it('dedupes only by tenant, connected account and exact provider ID in either insertion order, and marks missing IDs', async () => {
    const legacy = (id: string) => getDbPool().query(`insert into crm.social_replies (id, workspace_id, account_id, kind, external_id, body)
      values ($1,$2,$3,'dm',$4,'fixture')`, [randomUUID(), user.uid, igSocial, id]);
    const list = async () => (await getDbPool().query<{ external_id: string; channel_account_id: string; provider_identity_missing: boolean }>(
      `select external_id, channel_account_id, provider_identity_missing from crm.inbox_items where workspace_id = $1`, [user.uid])).rows;
    await legacy('same-id');
    await signedDm('instagram', 'same-id');
    await signedDm('instagram', 'reverse-order');
    await legacy('reverse-order');
    await legacy('');
    await signedDm('instagram');
    const inbox = await list();
    for (const ref of ['same-id', 'reverse-order']) expect(inbox.filter((row) => row.external_id === ref)).toEqual([
      { external_id: ref, channel_account_id: igChannel, provider_identity_missing: false },
    ]);
    expect(inbox.filter((row) => row.provider_identity_missing)).toHaveLength(2);
    expect(inbox.some((row) => row.external_id === '')).toBe(true);
  });
});
