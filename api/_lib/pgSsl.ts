/**
 * The TLS rule for every PostgreSQL connection this repository opens.
 *
 * A loopback server may run without TLS, because the disposable databases do. Every other server
 * must present a certificate chain we validate. An explicit `sslmode=disable` is honoured only on
 * loopback, so a remote URL that asks for plaintext still gets TLS and fails to connect rather than
 * sending credentials and rows in the clear.
 */
export type PgSsl = false | { rejectUnauthorized: boolean };

const LOOPBACK = ['localhost', '127.0.0.1', '::1'];

export function sslFor(connectionString: string): PgSsl {
  const url = new URL(connectionString);
  const sslMode = url.searchParams.get('sslmode');
  // Node keeps the brackets on an IPv6 literal hostname, so `::1` never matched the list.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const isLoopback = LOOPBACK.includes(host);
  return isLoopback && (sslMode === 'disable' || !sslMode) ? false : { rejectUnauthorized: true };
}
