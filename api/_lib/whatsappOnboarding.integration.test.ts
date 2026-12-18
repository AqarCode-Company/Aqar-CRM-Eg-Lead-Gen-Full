import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDbPool, closeDbPool } from './db.js';
import { handleChatbotAction } from './chatbotAdmin.js';
import { handleMetaWebhook } from './socialWebhooks.js';
import { openSecret } from './secretBox.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('WhatsApp onboarding', () => {
  const stamp = randomUUID();
  const owner = { uid: `wa-${stamp}`, email: null, emailVerified: true };
  const foreign = { ...owner, uid: `other-${stamp}` };
  const app = '1000111223';
  const secret = `secret-fixture-${stamp}`;
  const phoneNumberId = String(randomBytes(5).readUIntBE(0, 5) + 6_000_000_000_000);
  const wabaId = '4398560145789';
  const accessToken = `fixture-tenant-token-${stamp}`;
  const data = { phoneNumberId, wabaId, accessToken };
  const permissions = ['whatsapp_business_management', 'whatsapp_business_messaging'];
  const graph = vi.fn<typeof fetch>().mockImplementation(async (input, options) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe('graph.facebook.com');
    expect(options?.redirect).toBe('error');
    if (url.pathname.endsWith('/debug_token')) {
      expect(new Headers(options?.headers).get('authorization')).toBe(`Bearer ${app}|${secret}`);
      return Response.json({ data: { is_valid: true, app_id: app, scopes: permissions } });
    }
    expect(url.pathname).toContain(`/${wabaId}/phone_numbers`);
    expect(new Headers(options?.headers).get('authorization')).toContain('Bearer fixture-tenant-token-');
    return Response.json({ data: [{ id: phoneNumberId, display_phone_number: '+1 555 0100', verified_name: 'Demo' }] });
  });
  const connect = (payload: unknown, user = owner, provider: typeof fetch = graph) =>
    handleChatbotAction(user, 'chatbot-whatsapp-connect', payload, provider);
  const check = async () => (await getDbPool().query(`select workspace_id, settings, status, credentials_ciphertext
    from crm.channel_accounts where channel = 'whatsapp' and external_key = $1`, [phoneNumberId])).rows[0];
  function webhook(waba: string, age = 0, good = true) {
    const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: waba, changes: [{ value: {
      metadata: { phone_number_id: phoneNumberId }, messages: [{ id: randomUUID(), from: '15555552009', timestamp: Math.floor((Date.now() - age) / 1000), type: 'text', text: { body: 'Fixture message' } }],
    } }] }] });
    const sig = createHmac('sha256', good ? secret : 'invalid').update(rawBody).digest('hex');
    return handleMetaWebhook({ method: 'POST', query: {}, rawBody, headers: { 'x-hub-signature-256': `sha256=${sig}` } }, graph);
  }
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('META_APP_ID', app);
    vi.stubEnv('META_APP_SECRET', secret);
    vi.stubEnv('META_VERIFY_TOKEN', 'fixture-token');
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    await getDbPool().query(`insert into crm.workspaces (id, owner_id) values ($1, $1), ($2, $2)`, [owner.uid, foreign.uid]);
  });
  afterAll(async () => {
    await getDbPool().query(`delete from crm.workspaces where id = any($1)`, [[owner.uid, foreign.uid]]);
    await closeDbPool();
    vi.unstubAllEnvs();
  });
  it('does not save an invalid token or a number outside the WABA', async () => {
    const wrongApp = async () => Response.json({ data: { is_valid: true, app_id: '999999', scopes: permissions } });
    expect((await connect(data, owner, wrongApp)).body).toMatchObject({ code: 'chatbot_wa_token' });
    expect((await connect({ ...data, phoneNumberId: `${phoneNumberId}1` })).body).toMatchObject({ code: 'chatbot_wa_phone' });
    expect(await check()).toBeUndefined();
  });
  it('stores a sealed token without exposing identifiers across tenants', async () => {
    const result = await connect(data);
    expect(result.body).toMatchObject({ status: 'pending', onboardingState: 'awaiting_webhook' });
    expect(JSON.stringify(result)).not.toContain(accessToken);
    const stored = await check();
    expect(stored.credentials_ciphertext).not.toContain(accessToken);
    expect(openSecret(stored.credentials_ciphertext)).toBe(accessToken);
    expect(stored.workspace_id).toBe(owner.uid);
    expect((await connect(data, foreign)).status).toBe(409);
    const ownerResult = await handleChatbotAction(owner, 'chatbot-list', {});
    const otherResult = await handleChatbotAction(foreign, 'chatbot-list', {});
    expect(ownerResult.body).toMatchObject({ accounts: [{ status: 'pending', onboarding_state: 'awaiting_webhook' }] });
    expect(JSON.stringify(ownerResult)).not.toContain(stored.credentials_ciphertext);
    expect(otherResult.body).toMatchObject({ accounts: [] });
  });
  it('requires a fresh signed event from the matching WABA and pauses again on rotation', async () => {
    expect((await webhook(wabaId, 0, false)).status).toBe(401);
    await webhook('3212345688');
    await webhook(wabaId, 120000);
    expect((await check()).status).toBe('pending');
    await webhook(wabaId);
    expect(await check()).toMatchObject({ status: 'connected', settings: { onboarding_state: 'connected', first_webhook_at: expect.any(String) } });
    const { id } = (await connect({ ...data, accessToken: `${accessToken}-rotated` })).body as { id: string };
    expect(id).toBeTruthy();
    expect(await check()).toMatchObject({ status: 'pending', settings: { onboarding_state: 'awaiting_webhook' } });
    expect((await check()).settings).not.toHaveProperty('first_webhook_at');
  });
});
