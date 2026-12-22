/**
 * Build a pg config from DATABASE_URL without letting URL SSL parameters override
 * the explicit TLS policy passed to node-postgres.
 *
 * @typedef {false | { rejectUnauthorized: true }} PgSsl
 * @typedef {{ connectionString: string, ssl: PgSsl }} PgConnectionOptions
 */

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * @param {string} connectionString
 * @returns {PgConnectionOptions}
 */
export function pgConnectionOptions(connectionString) {
  const url = new URL(connectionString);

  // node-postgres also accepts host= in the query string. Classifying only the
  // authority hostname could therefore disable TLS while the driver dials a
  // different host. Require one unambiguous authority host.
  if (url.searchParams.has('host')) {
    throw new Error('DATABASE_URL must put the PostgreSQL host in the URL authority, not a host query parameter.');
  }

  for (const parameter of ['sslcert', 'sslkey', 'sslrootcert']) {
    if (url.searchParams.has(parameter)) {
      throw new Error('DATABASE_URL cannot include ' + parameter + '; configure TLS material outside the connection URL.');
    }
  }

  const sslModes = url.searchParams.getAll('sslmode');
  url.searchParams.delete('sslmode');

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const isLoopback = LOOPBACK.has(hostname);
  const canDisableTls = sslModes.length === 0 || (sslModes.length === 1 && sslModes[0] === 'disable');
  const ssl = isLoopback && canDisableTls ? false : { rejectUnauthorized: true };

  return { connectionString: url.toString(), ssl };
}
