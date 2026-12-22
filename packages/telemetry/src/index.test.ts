import { describe, expect, it } from 'vitest';
import { EVENT_NAME, createTelemetry, isSensitiveKey, isSensitiveValue, redact, type TelemetryEvent } from './index';

const at = new Date('2026-12-21T10:00:00.000Z');

function collector() {
  const events: TelemetryEvent[] = [];
  return { sink: { record: (event: TelemetryEvent) => events.push(event) }, events };
}

describe('telemetry', () => {
  it('records a validated event with the app and a fixed clock', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { app: 'crm', now: () => at });
    telemetry.event('crm.company_saved', { id: 'c1' });
    expect(events).toEqual([
      { name: 'crm.company_saved', level: 'info', at: at.toISOString(), data: { app: 'crm', id: 'c1' } },
    ]);
  });

  it('drops an invalid name instead of throwing', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    expect(() => telemetry.event('Not A Name')).not.toThrow();
    expect(() => telemetry.event('single')).not.toThrow();
    expect(events).toHaveLength(0);
  });

  it('never sends a failing sink error to the product', () => {
    const telemetry = createTelemetry(
      {
        record: () => {
          throw new Error('sink is down');
        },
      },
      { now: () => at },
    );
    expect(() => telemetry.event('app.failed')).not.toThrow();
  });

  it('redacts sensitive keys at any depth, case-insensitively, including arrays', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    telemetry.event('auth.attempt', {
      Authorization: 'Bearer x',
      user: { EMAIL: 'a@b.c', name: 'A' },
      list: [{ token: 't' }, 'ok'],
    });
    expect(events[0].data).toEqual({
      Authorization: '[omitted]',
      user: { EMAIL: '[omitted]', name: 'A' },
      list: [{ token: '[omitted]' }, 'ok'],
    });
  });

  it('records an error name and code, never its message or stack', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    const error = Object.assign(new Error('secret provider text'), { code: 'PGRST500' });
    telemetry.error('db.query_failed', error, { table: 'companies' });
    const data = events[0].data as { error: { name: string; code: string }; table: string };
    expect(data.error).toEqual({ name: 'Error', code: 'PGRST500' });
    expect(JSON.stringify(events[0])).not.toContain('secret provider text');
    expect(data.table).toBe('companies');
  });

  it('keeps a child scope chain and leaves the parent unchanged', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    telemetry.child('ideas').child('create').event('crm.idea_saved');
    telemetry.event('crm.root_event');
    expect(events[0].scope).toBe('ideas/create');
    expect(events[1].scope).toBeUndefined();
  });

  it('caps depth and handles circular data', () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(redact(circular)).toEqual({ a: 1, self: '[circular]' });

    let deep: unknown = 'end';
    for (let index = 0; index < 8; index += 1) deep = { next: deep };
    expect(JSON.stringify(redact(deep))).toContain('[depth limit]');
  });

  it('matches the documented event name shape', () => {
    expect(EVENT_NAME.test('crm.company_saved')).toBe(true);
    expect(EVENT_NAME.test('single')).toBe(false);
    expect(EVENT_NAME.test('Crm.saved')).toBe(false);
  });
});

describe('redaction policy', () => {
  it('removes credential and personal-data aliases at any depth, including array entries', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    telemetry.event('auth.attempt', {
      route: '/login',
      durationMs: 128,
      ok: false,
      retries: 0,
      password: 'pw-hunter2',
      passwd: 'pw-passwd',
      pwd: 'pw-pwd',
      secret: 'shh-secret',
      token: 'tok-canonical',
      apiKey: 'key-camel',
      api_key: 'key-snake',
      access_token: 'access-token-value',
      refreshToken: 'refresh-token-value',
      client_secret: 'client-secret-value',
      authorization: 'Bearer header-value',
      cookie: 'cookie-value',
      sessionId: 'session-value',
      otp: 'otp-112233',
      pin: 'pin-6543',
      cvv: 'cvv-987',
      ssn: 'ssn-123-45-6789',
      nationalId: 'nid-998877',
      phoneNumber: '+20 106 735 8073',
      emailAddress: 'person@example.com',
      iban: 'EG380019000500000000263180002',
      cardNumber: '4111 1111 1111 1111',
      nested: { list: [{ refresh_token: 'nested-refresh', email: 'nested@example.com', id: 'c1' }] },
      // A field nobody named in a list, whose value is nonetheless a credential.
      opaqueValue: 'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWo=',
      requestId: '7f9c24e8-1b3a-4c5d-9e6f-0a1b2c3d4e5f',
      fileHash: 'a3f1b2c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80',
    });

    const text = JSON.stringify(events[0]);
    for (const leaked of [
      'pw-hunter2',
      'pw-passwd',
      'pw-pwd',
      'shh-secret',
      'tok-canonical',
      'key-camel',
      'key-snake',
      'access-token-value',
      'refresh-token-value',
      'client-secret-value',
      'header-value',
      'cookie-value',
      'session-value',
      'otp-112233',
      'pin-6543',
      'cvv-987',
      'ssn-123-45-6789',
      'nid-998877',
      '106 735 8073',
      'person@example.com',
      'EG380019000500000000263180002',
      '4111 1111 1111 1111',
      'nested-refresh',
      'nested@example.com',
      'Zm9vYmFyYmF6cXV4',
    ]) {
      expect(text).not.toContain(leaked);
    }

    // Ordinary diagnostics and identifier shapes survive.
    const data = events[0].data as Record<string, unknown>;
    expect(data.route).toBe('/login');
    expect(data.durationMs).toBe(128);
    expect(data.ok).toBe(false);
    expect(data.retries).toBe(0);
    expect(data.requestId).toBe('7f9c24e8-1b3a-4c5d-9e6f-0a1b2c3d4e5f');
    expect(data.fileHash).toBe('a3f1b2c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80');
    expect(data.nested).toEqual({ list: [{ refresh_token: '[omitted]', email: '[omitted]', id: 'c1' }] });
  });

  it('redacts a key by its words however it is spelled, and a value by its shape', () => {
    expect(isSensitiveKey('access_token')).toBe(true);
    expect(isSensitiveKey('refreshToken')).toBe(true);
    expect(isSensitiveKey('API-KEY')).toBe(true);
    expect(isSensitiveKey('clientSecret')).toBe(true);
    expect(isSensitiveKey('phoneNumber')).toBe(true);
    expect(isSensitiveKey('emailAddress')).toBe(true);
    expect(isSensitiveKey('X-Auth-Token')).toBe(true);
    expect(isSensitiveKey('companyName')).toBe(false);
    expect(isSensitiveKey('durationMs')).toBe(false);
    expect(isSensitiveKey('monkeyCount')).toBe(false);

    expect(isSensitiveValue('a@b.co')).toBe(true);
    expect(isSensitiveValue('+201067358073')).toBe(true);
    expect(isSensitiveValue('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0')).toBe(true);
    expect(isSensitiveValue('sk_live_abcdefgh12345678')).toBe(true);
    expect(isSensitiveValue('/competitors/compare')).toBe(false);
    expect(isSensitiveValue('crm.company_saved')).toBe(false);
  });
});
