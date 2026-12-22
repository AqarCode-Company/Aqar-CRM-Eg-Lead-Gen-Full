import { pgConnectionOptions } from './pgConnectionOptions.js';

export type { PgConnectionOptions, PgSsl } from './pgConnectionOptions.js';
export { pgConnectionOptions };

export function sslFor(connectionString: string) {
  return pgConnectionOptions(connectionString).ssl;
}
