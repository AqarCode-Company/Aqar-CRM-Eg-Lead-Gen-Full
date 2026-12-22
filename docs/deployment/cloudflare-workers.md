# Deploying to Cloudflare Workers

- **Status:** Prepared, not yet deployed. The Worker `aqar-crm` exists on the account and its
  build currently fails at the deploy step; this page describes the shape that makes it work.
- **Audience:** DevOps, Release Engineers

## Shape

One Worker serves the whole product, the same way one Vercel project does:

| Piece | Where it comes from |
| --- | --- |
| The client | `dist/`, produced by the existing `pnpm run build` (Vite). Uploaded as static assets. |
| The API | `worker/index.ts`, which runs the existing handlers in `api/` through a Node-shaped adapter. |
| Client routes | `not_found_handling: single-page-application`, so `/companies/<id>` answers `index.html`. |

`wrangler.jsonc` at the repository root owns this: `main` is `worker/index.ts`, `assets.directory`
is `./dist`, `assets.binding` is `ASSETS`, and `assets.run_worker_first` is `["/api/*"]` so an API
request always reaches code and never an asset.

The Vercel build is untouched. `vercel.json` still builds `dist/` from `src/` and routes `/api/*` to
the functions in `api/`. Nothing in this shape reads or changes it.

## Project settings on the Worker

| Setting | Value |
| --- | --- |
| Root directory | `/` (the repository root - the pnpm workspace is here) |
| Build command | `pnpm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variables | none |

The root directory stays at `/` because the build needs the workspace: `pnpm install` resolves the
`@aqar/*` packages from the lockfile at the root, and `vite build` reads `vite.config.ts` there.
Pointing the root directory at a package is what the current build error asks for, and it is the
wrong answer for this repository - there is no package that builds the whole app.

`wrangler` needs to be a dependency of the root package so `npx wrangler deploy` resolves the same
version in CI and locally. Add it with the package manager rather than by hand, so the lockfile is
updated by the tool:

```
pnpm add -D wrangler@4
pnpm add @neondatabase/serverless
```

## Environment

| Variable | Secret | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon connection string for the CRM's PostgreSQL. Set with `wrangler secret put`, never in a file or a commit. |
| `METRICS_TOKEN` | yes | Bearer token for `/api/metrics`. Without it the endpoint answers 401 on Workers, because there is no loopback caller there. |
| `FIREBASE_*` / provider keys already used by `api/_lib` | yes | The same values the Vercel project holds. |

Nothing here is public. There is no `NEXT_PUBLIC_*` equivalent in this app: the client talks to
`/api/*` on its own origin.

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
`current_setting`, no `PREPARE`, no `LISTEN`, no temporary tables in `api/` or `src/` (the only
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

Two behaviours differ from the Express host on purpose:

- An unknown `/api/*` path answers `404`, never the SPA. Express answered `index.html` for some of
  these, which made a wrong request look like a page that worked.
- `/api/metrics` requires `METRICS_TOKEN`. Express allowed a loopback caller without one; a Worker
  has no loopback.

## Two behaviours that differ from the Express host, on purpose

- An unknown `/api/*` path answers `404`, never the SPA. Express answered `index.html` for some of
  these, which made a wrong request look like a page that worked.
- `/api/metrics` requires `METRICS_TOKEN`. Express allowed a loopback caller without one; a Worker
  has no loopback.

## Still open, and what is not carried

- **Rate limiting is not applied in the Worker entry.** `server.ts` wraps `/api/channels/feed`,
  `/api/social/oauth` and `/api/cron/social` in `api/_lib/rateLimit.ts`; the route table in
  `worker/index.ts` does not. `express-rate-limit` is an Express middleware, and wiring it into the
  fetch entry needs its own proof rather than a hopeful call. Until then those three paths are
  unthrottled on Workers. The database-backed limiter in `db.ts` (`consumeApiRateLimit`) is the one
  that holds across instances and is unaffected by the host.
- **Static assets carry no `X-Robots-Tag`.** Express sets `noindex, nofollow` on everything except
  `/privacy-policy`, `/terms` and `/data-deletion`. With `run_worker_first: ["/api/*"]` the Worker
  never sees a non-API request, so it cannot add the header; only API responses get it. Serving the
  client from Workers would need an `_headers` file in the assets directory to keep the current
  noindex policy.
- **`process.env`.** `db.ts` and the handlers read `process.env`, not the `env` argument. With
  `nodejs_compat` on this compatibility date, `process.env` carries the Worker's text bindings and
  secrets, which is what makes the unchanged data layer work. That is the one claim here that only
  a real deploy proves.
- **Cron.** `vercel.json` owns the schedules (`/api/cron/social`, `/api/channels/feed`). Workers
  Cron Triggers would need to declare the same paths in `wrangler.jsonc`; that is not part of this
  change.
