import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  confirmationFor,
  readSignedRequest,
  signedRequestFromBody,
} from './socialDataDeletion';

/** Meta's signed_request: payload, dot, HMAC-SHA256 of the payload under the app secret. */
function sign(payload: Record<string, unknown>, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const mac = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${mac}.${encoded}`;
}

describe('the data deletion callback', () => {
  it('reads the user id out of a request Meta signed', () => {
    const signed = sign({ user_id: '1234567890', issued_at: Math.floor(Date.now() / 1000) }, 'secret');
    expect(readSignedRequest(signed, 'secret')?.user_id).toBe('1234567890');
  });

  it('refuses a body signed with another secret', () => {
    const signed = sign({ user_id: '1' }, 'other');
    expect(readSignedRequest(signed, 'secret')).toBeNull();
  });

  it('refuses a payload that was edited after signing', () => {
    const signed = sign({ user_id: '1' }, 'secret');
    const [mac, encoded] = signed.split('.');
    const tampered = Buffer.from(JSON.stringify({ user_id: '2' }), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(encoded).not.toBe(tampered);
    expect(readSignedRequest(`${mac}.${tampered}`, 'secret')).toBeNull();
  });

  it('refuses an expired request and an empty one', () => {
    const expired = sign({ user_id: '1', expires: Math.floor(Date.now() / 1000) - 60 }, 'secret');
    expect(readSignedRequest(expired, 'secret')).toBeNull();
    expect(readSignedRequest('', 'secret')).toBeNull();
    expect(readSignedRequest('nodot', 'secret')).toBeNull();
  });

  it('finds the request in either body shape Meta sends', () => {
    const form = 'signed_request=abc.def';
    expect(signedRequestFromBody(form)).toBe('abc.def');
    expect(signedRequestFromBody(JSON.stringify({ signed_request: 'abc.def' }))).toBe('abc.def');
    expect(signedRequestFromBody('')).toBe('');
    expect(signedRequestFromBody('nothing=here')).toBe('');
  });

  it('answers with a confirmation url and the same code it reports', () => {
    const body = confirmationFor('https://aqar-crm-pink.vercel.app/', 'ABCD1234');
    expect(body.confirmation_code).toBe('ABCD1234');
    expect(body.url).toBe('https://aqar-crm-pink.vercel.app/data-deletion/confirmed?code=ABCD1234');
  });
});
