# Non-DB API Endpoint Inventory and Trust Boundaries

**Source baseline:** `main` @ `0a119a513f652ecd46b640f83cf216ffa1f3b042`  
**Sources:** complete `api/` directory listing, `server.ts`, `vercel.json`, endpoint adapters and shared handlers.  
**Scope:** route inventory and trust-boundary review. This document is not proof of runtime correctness; incremental controls are implemented in PR #601 and the remaining gates below stay open.

## 1. Discovered Vercel function routes

| Route | Adapter file | Method(s) | Identity / trust boundary | Data or side effect |
|---|---|---|---|---|
| `/api/db/:action` | `api/db/[action].ts` | POST; public pricing GET exception | Firebase verified-email bearer or scoped `aqc_` token; public pricing GET | Main workspace data API |
| `/api/webhooks/meta` | `api/webhooks/meta.ts` | GET/POST | GET Meta verify token; POST Meta HMAC signature | Meta comments/DMs/WhatsApp inbound |
| `/api/webhooks/telegram` | Rewritten to `/api/webhooks/meta` by `vercel.json` | POST | Telegram secret header plus account identifier | Telegram chatbot inbound |
| `/api/webhooks/resend` | `api/webhooks/resend.ts` | POST | Svix signature, timestamp tolerance, raw request body | Verified email delivery event logging |
| `/api/cron/social` | `api/cron/social.ts` | GET/POST | `CRON_SECRET` | Publish already-approved, due social posts |
| `/api/channels/feed` | `api/channels/feed.ts` | Feed read; GET/POST scheduled sync | SHA-256-hashed outbound feed token OR `CRON_SECRET` | Calendar availability read / stale inbound feed sync; raw feed tokens are returned only on create/rotate and never listed |
| `/api/social/oauth` | `api/social/oauth.ts` | GET | Signed OAuth state, no Firebase session | Meta OAuth callback and redirect |
| `/api/social/data-deletion` | `api/social/data-deletion.ts` | POST | Meta signed_request HMAC | Persist data-deletion request |
| `/api/email/send` | `api/email/send.ts` | Adapter delegates method behavior to handler | Firebase verified-email bearer | Resend outbound email or client handoff |
| `/api/sheets/fetch` | `api/sheets/fetch.ts` | Adapter delegates method behavior to handler | Firebase verified-email bearer | Fetch public Google Sheets CSV |
| `/api/v1/openapi.json` | `api/v1/openapi.json.ts` and Express `server.ts` mount | GET | Public API contract document | Exposes OpenAPI schema |
| `/api/health` | Express `server.ts` | GET | Public liveness | Static health status |
| `/api/ready` | Express `server.ts` | GET | Public readiness | Bounded DB connectivity status |
| `/api/metrics` | Express `server.ts` | GET | `METRICS_TOKEN` or loopback-only when unset | Prometheus metrics |

The public legal pages are static frontend routes, not API endpoints: `/privacy-policy`, `/terms`, `/data-deletion`, and `/data-deletion/confirmed`.

## 1.1 Shared IP-level ingress limits

Vercel adapters call the shared PostgreSQL limiter before body parsing/authentication; the Express server applies the same policy before route handlers. The limiter stores only an HMAC-SHA-256 IP pseudonym, never a raw address. It trusts Vercel's `x-vercel-forwarded-for`, Cloudflare's `cf-connecting-ip`, or the direct socket address; arbitrary `X-Forwarded-For` is not trusted.

| Route family | Shared IP threshold |
|---|---:|
| `/api/db/:action` | 300 / minute |
| `/api/email/send`, `/api/sheets/fetch` | 30 / minute each |
| `/api/channels/feed` | 60 / minute |
| Meta/Telegram and Resend webhooks | 300 / minute each |
| `/api/social/oauth` | 20 / minute |
| `/api/social/data-deletion` | 60 / minute |
| `/api/cron/social` | 30 / minute |
| `/api/health`, `/api/v1/openapi.json` | 120 / minute each |
| Other Express `/api/*` routes | 600 / minute |

These are additional to per-workspace limits on selected authenticated/provider actions. The optional `API_RATE_LIMIT_SECRET` overrides the HMAC key; the limiter otherwise derives it from `DATABASE_URL`. Keep #18 open until deployment proxy headers are verified and thresholds are calibrated from production telemetry.

## 2. Verified trust-boundary details

### Meta webhook

- GET handshake requires `META_VERIFY_TOKEN` and `hub.mode=subscribe`.
- POST requires `META_APP_SECRET` and validates `X-Hub-Signature-256` against the exact raw body before JSON parsing.
- Request body is capped at 2 MiB in the Vercel adapter; the raw signed body is read before JSON parsing.
- Workspace is derived from a uniquely matched connected page/account identity; ambiguous matches are not assigned to a workspace.
- Inbound social rows use provider account/external ID uniqueness to avoid duplicate comment insertion.
- Telegram is routed through the same Vercel function but requires its own secret header and account ID.

### Resend webhook

- Requires `RESEND_WEBHOOK_SECRET`.
- Validates Svix ID, timestamp, signature and a five-minute timestamp tolerance against the exact raw body.
- Raw body is capped at 256 KiB in both Vercel and Express adapters; the Vercel route disables pre-parsing.
- Logs omit recipient addresses and provider free-text diagnostics; only verified event metadata is retained in logs.
- Current handler logs verified event metadata and returns success. It explicitly does not persist delivery events against CRM activities yet; this is a known functional gap, not a verified end-to-end delivery-state workflow.

### Meta OAuth

- Callback is a browser GET without Firebase session.
- Workspace context is expected to travel in signed OAuth state and is passed to `completeOAuth`.
- Verify in `socialAccounts.ts` that state is single-use, expires, is bound to initiating workspace/user, and is removed/consumed atomically. This is a mandatory closure item; this route file alone does not prove those internals.

### Meta data deletion

- Requires `META_APP_SECRET` and verifies the signed request before using the payload.
- Raw body is capped at 2 MiB, including platform-preparsed body paths, and the Vercel route disables pre-parsing.
- Persistence failures return a generic 503; database exception messages are not exposed.
- Stores a request row and returns a confirmation URL/code.
- The callback records receipt; this adapter does not itself perform deletion. Operational deletion fulfillment, status transitions, retention and proof-of-completion need a separate workflow.

### Cron publishing

- `handleSocialCron` rejects missing `CRON_SECRET` and compares the supplied credential before publishing.
- **Resolved on `main` in commit `1f5ea608a6f29c212a8f5a2d0960f1448edcb2cd`:** `handleSocialCron` reads only the `Authorization: Bearer` header; `socialCron.test.ts` rejects a correct secret supplied in the query string. External schedulers must use the header before rollout.
- The publish function is described as only publishing already-approved and due posts. Confirm approval and tenant predicates in `socialPublish.ts`.

### Channel feed

- Outbound feed requires an opaque token of at least 16 characters; unknown tokens return 404.
- Calendar read is scoped by the workspace resolved from the matching outbound feed token.
- Resolved feed reads consume a shared PostgreSQL-backed limit of 120 requests per workspace per 10 minutes (`channel-feed-read`, migration `0086_channel_feed_read_rate_limit.sql`), and manual inbound sync is limited to 30 requests per workspace per 10 minutes (`channel-feed-sync`, migration `0089_channel_sync_and_comms_rate_limits.sql`); these are shared by Vercel and Express.
- Scheduled inbound sync uses `CRON_SECRET` when no feed token is supplied.
- Feed URLs are bearer-like secrets and are currently stored in `crm.channel_feeds.out_token` in plaintext; a database read exposes active feed URLs. Rotation is workspace-scoped, but hashed-at-rest storage and a one-time display/rotate UX are still required. The shared limiter currently applies after a valid token resolves; invalid-token/IP-level ingress limiting remains a separate control.
- Inbound calendar URLs are checked on every redirect hop by `publicHostCheck`, limited to public HTTP(S) hosts and bounded by a 10-second timeout and 512 KiB response cap; retain regression coverage for DNS rebinding and redirect chains.

### Web search

- `web-search-run` sends the names of a market and a place to Tavily, and nothing else from the workspace. The key is the deployment's, read on the server only. The DB dispatcher applies a shared limit of 20 calls per workspace per 10 minutes (migration `0088_web_search_rate_limit.sql`).
- What comes back is untrusted: only `http` and `https` addresses without credentials are kept, titles and extracts are stored and shown as text, and no page is opened by the search.
- Results stay proposals until a person keeps them. The assistant's proposal actions refuse them.

### Email and Google Sheets

- Both use the shared Firebase verified-email authentication boundary and shared PostgreSQL per-workspace rate limits.
- Shared JSON parsing is bounded at 8 MiB; email applies its stricter handler-level field/payload limits.
- Sheets parser only accepts `docs.google.com/spreadsheets/d/<id>` and constructs the export URL. Redirects are manual, limited to HTTPS Google-owned export hosts, checked through `publicHostCheck` at each hop, limited to four hops and 10 seconds total, and capped at 5 MiB both by Content-Length and streamed-byte counting.
- Email consent, suppression, audit correlation, abuse controls and delivery persistence still need review.

## 3. Express vs Vercel route parity

The Vercel file tree contains `api/social/oauth.ts`, `api/social/data-deletion.ts`, `api/cron/social.ts` and `api/v1/openapi.json.ts`. Express `server.ts` explicitly mounts `/api/v1/openapi.json` (using the shared `OPENAPI_SPEC`), as well as Meta/Telegram/Resend webhooks, health/readiness/metrics, sheets, DB actions, channel feed and email send. The remaining routes without a corresponding Express mount in the inspected server are `/api/social/oauth`, `/api/social/data-deletion`, and `/api/cron/social`.

Treat those three as Vercel-only until an explicit Express adapter or a deliberate runtime-parity decision is added. Do not include OpenAPI in the parity gap.

## 4. Routing and deployment observations

- `vercel.json` rewrites `/api/webhooks/telegram` to `/api/webhooks/meta`.
- Scheduled social publish: `/api/cron/social` at `0 16 * * *`.
- Channel feed sync: `/api/channels/feed` at `15 3 * * *`; a second schedule named `channel-sync-retry` runs every 15 minutes.
- API routes receive `X-Robots-Tag: noindex, nofollow`.
- `vercel.json` deploys only from `main` according to its Git deployment configuration; confirm branch preview expectations against project settings.

## 5. Findings and closure gates

| ID | Finding / risk | Evidence | Priority | Required follow-up |
|---|---|---|---|---|
| API-01 | Cron credentials in query strings can leak through logs, monitoring and copied URLs | `api/_lib/socialCron.ts`, `api/cron/social.ts` | High | [x] Require Authorization Bearer only; reject query-string credentials and test the Vercel header contract. External schedulers must migrate to the header before rollout |
| API-02 | Resend verified events are logged but not persisted to CRM activity/outbox state | `api/_lib/webhooks.ts` | Medium | Define event correlation, persistence, idempotency and delivery-state transitions |
| API-03 | Data-deletion callback records receipt but does not perform deletion | `api/social/data-deletion.ts`, `socialDataDeletion.ts` | High/compliance | Define fulfillment SLA, tenant/account mapping, deletion executor, evidence and completion status |
| API-04 | OAuth callback state was signed and time-limited but reusable during its validity window; future-issued timestamps were accepted | `api/_lib/socialAccounts.ts`, `api/_lib/socialWebhooks.ts` | High | [x] Persist only a SHA-256 state hash, atomically consume each callback once, bind stored state to workspace/account/scopes, reject future/expired states, and cover replay/concurrency semantics. Migration `0026_social_oauth_states.sql` adds the state ledger |
| API-05 | Potential Express/Vercel route parity gap | `server.ts` vs `api/` tree | Medium | Confirm intended runtime support; add explicit parity tests or document Vercel-only endpoints |
| API-06 | Feed token is a bearer secret in URL by design and is currently stored in plaintext | `api/channels/feed.ts`, `api/_lib/channelFeeds.ts`, migration `0020` | High | Hash at rest, return the raw URL only at create/rotate time, preserve revocation, and test no token logging. New shared per-workspace feed read limit is in PR #601; invalid-token/IP limiting remains open |
| API-07 | Sheets proxy redirect and response resource limits | `api/_lib/apiHandlers.ts`, `api/_lib/apiHandlers.test.ts` | Medium | [x] Manual Google-owned HTTPS redirects, public-host checks per hop, four-hop/10-second bounds, 5 MiB streamed response cap and regression tests. DNS rebinding remains constrained by the Google-owned host allow-list |
| API-08 | Public health/readiness/OpenAPI exposure needs deployment policy | `server.ts`, `api/v1/openapi.json.ts` | Low/Medium | Ensure only intended metadata is returned and no sensitive config/labels are exposed |

## 6. Phase 0 closure checklist

- [ ] Reconcile every Vercel API file with the Express route mounts and intended runtime support.
- [x] Inspect OAuth state implementation and tests: one-time workspace/account-bound consumption and future/expired-state rejection are implemented; see `api/_lib/socialAccounts.ts`, `api/_lib/socialOauth.test.ts`, and migration `0026_social_oauth_states.sql`.
- [ ] Inspect `socialPublish.ts` for approval, workspace isolation, lock/claim, duplicate delivery and retry safety.
- [x] Remove query-string cron secret support in a separately reviewed runtime change; header-only behavior and query-secret rejection are covered by `api/_lib/socialCron.test.ts`.
- [ ] Define Resend event persistence and duplicate handling.
- [ ] Define data deletion fulfillment, not just request intake.
- [ ] Inspect feed token generation/storage/rotation and inbound URL safety.
- [ ] Add route-level integration tests for all trust-boundary types.
- [ ] Confirm deployment secrets and cron configuration without exposing secret values.

This inventory is documentation, not a runtime proof. PR #601 adds bounded ingress, safe error responses, PII-safe Resend logging and shared feed-read limiting; the unresolved findings and closure checklist remain open.
