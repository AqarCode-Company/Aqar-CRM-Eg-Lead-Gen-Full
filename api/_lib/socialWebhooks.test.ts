import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { handleMetaWebhook } from './socialWebhooks';

/**
 * The webhook is the one place where Meta's content reaches the database without a Firebase token.
 * The tests here are about what it refuses: an unsigned body, a body signed with another secret, a
 * handshake with the wrong token. Storing an event needs a database, so that part is covered by
 * the integration test.
 */
describe('the Meta webhook route', () => {
  const query = { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': '42' };

  it('answers the subscription handshake with the challenge, in plain text', async () => {
    process.env.META_VERIFY_TOKEN = 'verify-me';
    const result = await handleMetaWebhook({ method: 'GET', query, rawBody: '', headers: {} });
    expect(result.status).toBe(200);
    expect(result.body).toBe('42');
  });

  it('refuses the handshake with the wrong token', async () => {
    process.env.META_VERIFY_TOKEN = 'verify-me';
    const result = await handleMetaWebhook({
      method: 'GET',
      query: { ...query, 'hub.verify_token': 'guess' },
      rawBody: '',
      headers: {},
    });
    expect(result.status).toBe(403);
  });

  it('refuses a POST whose signature is missing or wrong', async () => {
    process.env.META_APP_SECRET = 'secret';
    const body = JSON.stringify({ object: 'page', entry: [] });
    const unsigned = await handleMetaWebhook({ method: 'POST', query: {}, rawBody: body, headers: {} });
    expect(unsigned.status).toBe(401);
    const wrong = await handleMetaWebhook({
      method: 'POST',
      query: {},
      rawBody: body,
      headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', 'other').update(body).digest('hex')}` },
    });
    expect(wrong.status).toBe(401);
  });

  it('refuses everything when the app secret is not configured', async () => {
    delete process.env.META_APP_SECRET;
    const result = await handleMetaWebhook({ method: 'POST', query: {}, rawBody: '{}', headers: {} });
    expect(result.status).toBe(503);
  });
});
