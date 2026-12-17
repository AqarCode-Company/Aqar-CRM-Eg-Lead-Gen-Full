import { Readable } from 'node:stream';
import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import handler from '../webhooks/meta.js';

afterEach(() => vi.unstubAllEnvs());
it('verifies the bytes received by the Node route, without calling the body parser', async () => {
  const secret = 'local-fixture';
  vi.stubEnv('META_APP_SECRET', secret);
  const raw = Buffer.from('{\n "entry": [], "object": "whatsapp_business_account", "fixture": "مرحبا" \n}');
  const sign = (text: Buffer) => `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
  const send = async (signature: string) => {
    const req = Object.assign(Readable.from([raw.subarray(0, raw.length - 7), raw.subarray(raw.length - 7)]), {
      method: 'POST', url: '/api/webhooks/meta', headers: { 'x-hub-signature-256': signature },
    });
    Object.defineProperty(req, 'body', { get() { throw new Error('Lazy parser used'); } });
    let sent: unknown;
    const res = { statusCode: 0, setHeader() {}, end(body: string) { sent = JSON.parse(body); } };
    await handler(req as never, res as never);
    return { status: res.statusCode, body: sent };
  };
  expect(await send(sign(raw))).toMatchObject({ status: 200, body: { received: true } });
  expect(await send(sign(Buffer.from(JSON.stringify(JSON.parse(raw.toString())))))).toMatchObject({ status: 401 });
});
