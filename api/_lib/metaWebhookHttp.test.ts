import { Readable } from 'node:stream';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const ipLimit = vi.hoisted(() => vi.fn());
vi.mock('./ipRateLimit.js', () => ({ enforceIpRateLimit: ipLimit }));
import handler from '../webhooks/meta.js';

beforeEach(() => ipLimit.mockResolvedValue(true));
afterEach(() => { vi.unstubAllEnvs(); ipLimit.mockReset(); });

/**
 * Drives the real Node handler, not handleMetaWebhook: the Telegram dispatch lives in this file,
 * above the Meta branch, and a bad edit there is invisible to a test that calls the library directly.
 * Both routes are exercised through the one exported handler that Vercel deploys.
 */
function request(input: { method?: string; url?: string; body?: Buffer | string; headers?: Record<string, string> }) {
  const raw = input.body === undefined ? [] : [Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body)];
  const req = Object.assign(Readable.from(raw), {
    method: input.method ?? 'POST',
    url: input.url ?? '/api/webhooks/meta',
    headers: input.headers ?? {},
  });
  const sent = { status: 0, body: '' };
  const res = {
    statusCode: 0,
    setHeader() {},
    end(body: string) {
      sent.status = this.statusCode;
      sent.body = body;
    },
  };
  return { req, res, sent };
}

it('verifies the bytes received by the Node route, without calling the body parser', async () => {
  const secret = 'local-fixture';
  vi.stubEnv('META_APP_SECRET', secret);
  const raw = Buffer.from('{\n "entry": [], "object": "whatsapp_business_account", "fixture": "مرحبا" \n}');
  const sign = (text: Buffer) => `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
  const send = async (signature: string) => {
    const { req, res, sent } = request({ body: raw, headers: { 'x-hub-signature-256': signature } });
    Object.defineProperty(req, 'body', { get() { throw new Error('Lazy parser used'); } });
    await handler(req as never, res as never);
    return { status: sent.status, body: JSON.parse(sent.body) };
  };
  expect(await send(sign(raw))).toMatchObject({ status: 200, body: { received: true } });
  expect(await send(sign(Buffer.from(JSON.stringify(JSON.parse(raw.toString())))))).toMatchObject({ status: 401 });
});

it('routes a Telegram callback inside the Meta function instead of throwing', async () => {
  // A bad account id is refused before any database work, so this proves the branch runs and answers.
  const { req, res, sent } = request({
    url: '/api/webhooks/telegram?account=not-a-uuid',
    body: JSON.stringify({ message: { message_id: 1 } }),
    headers: { 'x-telegram-bot-api-secret-token': 'x'.repeat(43) },
  });
  await handler(req as never, res as never);
  expect(sent.status).toBe(401);
  expect(JSON.parse(sent.body)).toMatchObject({ code: 'bad_webhook' });
});

it('refuses a non-POST Telegram callback and a callback with no account', async () => {
  const get = request({ method: 'GET', url: '/api/webhooks/telegram?account=not-a-uuid', headers: { 'x-telegram-bot-api-secret-token': 'x'.repeat(43) } });
  await handler(get.req as never, get.res as never);
  expect(get.sent.status).toBe(405);
  const noAccount = request({ url: '/api/webhooks/telegram', headers: { 'x-telegram-bot-api-secret-token': 'x'.repeat(43) } });
  await handler(noAccount.req as never, noAccount.res as never);
  expect(noAccount.sent.status).toBe(401);
});
