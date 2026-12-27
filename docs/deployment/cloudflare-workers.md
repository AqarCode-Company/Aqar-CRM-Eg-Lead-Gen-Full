# Deploying to Cloudflare Workers

- **Status:** The API is live as the Worker `aqar-crm` and reads the production database. The
  applications follow, `crm-sales` first ([The applications](#the-applications)).
- **Audience:** DevOps, Release Engineers

## Shape

One Worker, `aqar-crm`, runs the API: `worker/index.ts` calls the existing handlers in `api/` through a
Node-shaped adapter. It serves no page and uploads no asset; each application is a Worker of its own.
`wrangler.jsonc` at the repository root owns this. Nothing here reads or changes the Vercel projects.

## The applications

Cloudflare holds a second copy of the applications, always on the newest `main`, for the day Vercel
refuses a deployment or is down ([D-021](../decisions/decision-log.md)). It is not a switch: an address
under `vercel.app` cannot move to another host, so the copy has its own addresses, and a person signs
in there separately.

- **One Worker per application**, `aqar-<app>`, built by `scripts/deploy-cloudflare-app.mjs` with the
  OpenNext adapter. The adapter is locked in `cloudflare/`, outside the workspace, so no other install
  carries it.
- **The API is on the application's own origin.** `cloudflare/entry.mjs` hands `/api/*` to `aqar-crm`
  through a service binding, so there is no allowed origin to maintain.
- **One address, as on Vercel.** People open the `crm-sales` copy, which hands another application's
  paths to that application's Worker through a service binding. An application without a copy yet is
  linked to on the product's Vercel address. `COPIES` in the deploy script is the list.
- **The free plan allows 10 ms of CPU a request** and 100,000 requests a day
  ([Limits](https://developers.cloudflare.com/workers/platform/limits/), checked 2026-12-27). Every page
  is rendered on request, because the language and the theme come from cookies, so the cost of a page
  is measured on `crm-sales` before the other six are added to the matrix in
  `deploy-mirror-cloudflare.yml`.
- **Google sign-in needs the address in Firebase**, under Authorized domains, for each copy.

## Project settings on the API Worker

| Setting | Value |
| --- | --- |
| Root directory | `/` (the repository root, because the pnpm workspace is here) |
| Build command | none |
| Deploy command | `npx wrangler deploy` |

`wrangler` and `@neondatabase/serverless` are dependencies of the root package, so CI and a local
deploy resolve the same versions.

## Environment

| Variable | Secret | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon connection string for the CRM's PostgreSQL. Set with `wrangler secret put`, never in a file or a commit. |
| `METRICS_TOKEN` | yes | Bearer token for `/api/metrics`. Without it the endpoint answers 401 on Workers, because there is no loopback caller there. |
| `FIREBASE_*` / provider keys already used by `api/_lib` | yes | The same values the Vercel project holds. |

Nothing here is public.

## Database: the driver swap, and what it does not change

A Worker has no raw TCP socket, so node-postgres cannot run there. `@neondatabase/serverless`
exposes the same `Pool`/`PoolClient` surface over WebSockets, and `wrangler.jsonc` aliases the bare
`pg` specifier to `worker/pgDriver.ts`:

```jsonc
"alias": { "pg": "./worker/pgDriver.ts" }
```

That is the whole swap. `api/_lib/db.ts` and every handler under `api/` still import `pg` and are
**unchanged by this deployment**: the Vercel functions, `tsx server.ts` and the test suites keep
node-postgres over TCP, and only the Worker bundle resolves that import to the Neon driver. The
alternative - changing the import inside `db.ts` - would have moved the Vercel functions onto the
Neon driver too, with no deploy proof for them, and it breaks every local and CI PostgreSQL path:
the driver rewrites `postgresql://host/db` to `wss://host/v2`, which a plain PostgreSQL server
answers on neither port nor protocol. The CI gate's service container is exactly that.

Why WebSockets rather than the driver's HTTP mode: `api/_lib/db.ts` runs interactive transactions,
`begin`/`commit` as separate statements on one client, and holds `pg_advisory_xact_lock` inside them
(`api/_lib/telegramChatbot.ts`, `api/_lib/workflows.ts`). HTTP mode sends each query as its own
request and cannot keep a transaction on one session.

What was checked in the data layer before choosing this: no `SET`, no `set_config`, no
`current_setting`, no `PREPARE`, no `LISTEN`, no temporary tables in `api/` (the only
temporary tables in the tree are in `api/_lib/dbPagination.integration.test.ts`, which talks to a
local database through its own `pg` Pool). The only session-scoped objects are the two
transaction-scoped advisory locks above, both issued on a client taken from `pool.connect()` inside
an explicit `begin`/`commit` (`transaction()` in `workflows.ts`, `chatbotTransaction()` in
`chatbotRuntime.ts`, `runWrite()` in `db.ts`). `pg_advisory_xact_lock` is released at commit or
rollback, so it needs one connection for the length of one transaction and nothing longer, which is
what the WebSocket `Pool` provides.

TLS survives the swap. The transport is a `wss://` connection, so the channel is encrypted and the
server certificate is verified by the WebSocket handshake; `forceDisablePgSSL` is on by default and
turns off the separate PostgreSQL-level SSL negotiation, which would only double-encrypt the same
bytes. The rule from #296 still holds: `pgConnectionOptions` deletes `sslmode` from the connection
string it returns, so a remote `DATABASE_URL` cannot ask the Worker for plaintext either. There is
one local-only consequence, and it does not apply here: a loopback `DATABASE_URL` with
`sslmode=disable`, which `pgConnectionOptions` still allows for a disposable local database, is
reached over TCP by node-postgres and never through this driver.

## What the adapter does and does not carry

`worker/http-adapter.ts` gives the handlers the `req`/`res` surface they use: `req.body`,
`req.query`, `req.params`, `req.headers`, `req.get`, `req.socket.remoteAddress`, and `res.status`,
`setHeader`, `getHeader`, `json`, `send`, `type`, `end`, `headersSent`.

It does not carry server-sent events, streaming a body to the client before the handler returns, or
`for await (const chunk of req)`. No handler in `api/` uses those today; a new one that does would
need a real change here rather than a silent one.

## Two behaviours that differ from the Express host, on purpose

- Any path outside the route table answers `404`.
- `/api/metrics` requires `METRICS_TOKEN`. Express allowed a loopback caller without one; a Worker
  has no loopback.

## Still open, and what is not carried

- **Rate limiting is not applied in the Worker entry.** `server.ts` wraps `/api/channels/feed`,
  `/api/social/oauth` and `/api/cron/social` in `api/_lib/rateLimit.ts`; the route table in
  `worker/index.ts` does not. `express-rate-limit` is an Express middleware, and wiring it into the
  fetch entry needs its own proof rather than a hopeful call. Until then those three paths are
  unthrottled on Workers. The database-backed limiter in `db.ts` (`consumeApiRateLimit`) is the one
  that holds across instances and is unaffected by the host.
- **`process.env`.** `db.ts` and the handlers read `process.env`, not the `env` argument. With
  `nodejs_compat` on this compatibility date, `process.env` carries the Worker's text bindings and
  secrets, which is what makes the unchanged data layer work. That is the one claim here that only
  a real deploy proves.
- **Cron.** `vercel.json` owns the schedules (`/api/cron/social`, `/api/channels/feed`). Workers
  Cron Triggers would need to declare the same paths in `wrangler.jsonc`; that is not part of this
  change.
