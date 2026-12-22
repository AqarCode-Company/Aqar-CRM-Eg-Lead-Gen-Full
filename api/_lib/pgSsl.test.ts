import { describe, expect, it } from 'vitest';
import { pgConnectionOptions, sslFor } from './pgSsl';

describe('the PostgreSQL connection policy', () => {
  it('allows loopback databases without TLS for disposable local work', () => {
    expect(sslFor('postgresql://postgres:postgres@localhost:5432/aqar_test')).toBe(false);
    expect(sslFor('postgresql://postgres:postgres@127.0.0.1:5432/aqar_test')).toBe(false);
    expect(sslFor('postgresql://postgres:postgres@[::1]:5432/aqar_test')).toBe(false);
    expect(sslFor('postgresql://postgres:postgres@localhost:5432/aqar_test?sslmode=disable')).toBe(false);
  });

  it('enforces certificate verification on remote hosts, including URLs that requested plaintext', () => {
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar?sslmode=disable')).toEqual({ rejectUnauthorized: true });
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar?sslmode=require')).toEqual({ rejectUnauthorized: true });
    expect(sslFor('postgresql://u:p@db.example.com:5432/aqar')).toEqual({ rejectUnauthorized: true });
  });

  it('removes sslmode before passing the URL to pg, while preserving unrelated parameters', () => {
    const options = pgConnectionOptions(
      'postgresql://u:p@db.example.com:5432/aqar?sslmode=disable&channel_binding=require',
    );
    const parsed = new URL(options.connectionString);
    expect(parsed.searchParams.has('sslmode')).toBe(false);
    expect(parsed.searchParams.get('channel_binding')).toBe('require');
    expect(options.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('rejects host overrides that could change the server after TLS classification', () => {
    expect(() =>
      pgConnectionOptions('postgresql://u:p@localhost:5432/aqar?host=db.example.com&sslmode=disable'),
    ).toThrow(/host query parameter/);
  });

  it('rejects URL certificate settings that would override the explicit TLS policy', () => {
    expect(() =>
      pgConnectionOptions('postgresql://u:p@db.example.com:5432/aqar?sslrootcert=%2Ftmp%2Fca.pem'),
    ).toThrow(/sslrootcert/);
  });

  it('does not treat a lookalike host as loopback', () => {
    expect(sslFor('postgresql://u:p@localhost.evil.example:5432/aqar?sslmode=disable')).toEqual({
      rejectUnauthorized: true,
    });
  });
});
