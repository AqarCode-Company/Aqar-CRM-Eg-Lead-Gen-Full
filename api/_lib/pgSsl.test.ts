import { describe, expect, it } from 'vitest';
import { sslFor } from './pgSsl';

describe('the PostgreSQL TLS rule', () => {
  it('leaves a loopback server without TLS, which is what the disposable databases use', () => {
    expect(sslFor('postgresql://postgres:postgres@localhost:5432/aqar_test')).toBe(false);
    expect(sslFor('postgresql://postgres:postgres@127.0.0.1:5432/aqar_test')).toBe(false);
    expect(sslFor('postgresql://postgres:postgres@[::1]:5432/aqar_test')).toBe(false);
  });

  it('honours sslmode=disable on loopback only', () => {
    expect(sslFor('postgresql://postgres:postgres@localhost:5432/aqar_test?sslmode=disable')).toBe(false);
  });

  it('validates the certificate of every remote server, even when the URL asks for plaintext', () => {
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar?sslmode=disable')).toEqual({ rejectUnauthorized: true });
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar')).toEqual({ rejectUnauthorized: true });
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar?sslmode=require')).toEqual({ rejectUnauthorized: true });
  });

  it('never disables verification for a host that merely looks loopback', () => {
    expect(sslFor('postgresql://u:p@localhost.evil.example:5432/aqar?sslmode=disable')).toEqual({ rejectUnauthorized: true });
  });
});
