import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { handleResendWebhook, verifyResendSignature } from './webhooks.js';

describe('Resend webhook signature verification', () => {
  const now = 1_700_000_000;
  const timestamp = String(now);
  const id = 'evt_fixture_123';
  const body = JSON.stringify({ type: 'email.delivered', data: { email_id: 'email_fixture' } });
  const key = Buffer.from('0123456789abcdef0123456789abcdef');
  const secret = `whsec_${key.toString('base64')}`;

  function headers(signingKey: Buffer, signedTimestamp = timestamp) {
    const signature = createHmac('sha256', signingKey)
      .update(`${id}.${signedTimestamp}.${body}`)
      .digest('base64');
    return {
      'svix-id': id,
      'svix-timestamp': signedTimestamp,
      'svix-signature': `v1,${signature}`,
    };
  }

  it('accepts a valid Svix signature with a canonical 32-byte secret', () => {
    expect(verifyResendSignature(body, headers(key), secret, now)).toEqual({ ok: true });
  });

  it.each(['whsec_', 'whsec_%%%', 'whsec_' + Buffer.from('short').toString('base64')])(
    'rejects malformed or undersized signing secrets: %s',
    (malformed) => {
      expect(verifyResendSignature(body, headers(Buffer.alloc(0)), malformed, now)).toMatchObject({
        ok: false,
        reason: 'Webhook signing secret is malformed.',
      });
    },
  );

  it('rejects an expired timestamp even when the signature is otherwise valid', () => {
    expect(verifyResendSignature(body, headers(key), secret, now + 301)).toMatchObject({
      ok: false,
      reason: 'Webhook timestamp is outside the allowed tolerance.',
    });
  });

  it('reports malformed signing configuration before checking request headers', () => {
    const previous = process.env.RESEND_WEBHOOK_SECRET;
    try {
      process.env.RESEND_WEBHOOK_SECRET = 'whsec_';
      expect(handleResendWebhook(body, {}).status).toBe(503);
    } finally {
      if (previous === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
      else process.env.RESEND_WEBHOOK_SECRET = previous;
    }
  });

  it('rejects missing request headers when signing configuration is valid', () => {
    const previous = process.env.RESEND_WEBHOOK_SECRET;
    try {
      process.env.RESEND_WEBHOOK_SECRET = secret;
      expect(handleResendWebhook(body, {}).status).toBe(401);
    } finally {
      if (previous === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
      else process.env.RESEND_WEBHOOK_SECRET = previous;
    }
  });
});
