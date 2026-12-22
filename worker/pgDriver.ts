/**
 * The PostgreSQL driver the Worker build gets in place of node-postgres.
 *
 * `wrangler.jsonc` aliases the bare `pg` specifier to this module, so `api/_lib/db.ts` and every
 * handler under `api/` keep importing `pg` and stay byte-identical to the Node hosts. Only the
 * Worker bundle resolves that import here. The Vercel functions, `tsx server.ts` and the test
 * suites still get node-postgres over TCP, so nothing about them changes with this file.
 *
 * WebSockets, not the driver's HTTP mode: `api/_lib/db.ts` runs interactive transactions - `begin`
 * and `commit` as separate statements on one client - and holds `pg_advisory_xact_lock` inside
 * them (`api/_lib/telegramChatbot.ts`, `api/_lib/workflows.ts`). HTTP mode sends each query as its
 * own request and cannot keep a transaction on one session.
 *
 * TLS survives the swap. The transport is a `wss://` connection, so the channel is encrypted and
 * the server certificate is checked by the WebSocket handshake; `forceDisablePgSSL` (on by default)
 * turns off the separate PostgreSQL-level SSL negotiation, which would only double-encrypt the same
 * bytes. And `sslmode` is stripped from the connection string by `pgConnectionOptions` before this
 * driver sees it, so a remote `DATABASE_URL` still cannot ask for plaintext - the rule
 * `api/_lib/pgSsl.ts` and #296 exist to enforce.
 */
import { Pool, neonConfig } from '@neondatabase/serverless';

export type { PoolClient } from '@neondatabase/serverless';
export { Pool };

// Workers provide a global WebSocket, and Node 22+ does too. The driver has to be told to use it,
// otherwise the Pool has no transport at all.
if (!neonConfig.webSocketConstructor && typeof WebSocket !== 'undefined') {
  neonConfig.webSocketConstructor = WebSocket as unknown as typeof neonConfig.webSocketConstructor;
}
