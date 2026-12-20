# API Action Catalogue and Provider Dependency Map

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Primary sources:** `api/db/[action].ts`, `api/_lib/db.ts`, `api/_lib/dbActions.ts`, `api/_lib/tokenAuth.ts`, `api/_lib/apiHandlers.ts`, `server.ts`, `vercel.json`.
- **Reconciles with:** [architecture/api-action-catalogue-and-authorization.md](../architecture/api-action-catalogue-and-authorization.md) (which is the authoritative handler map) and [architecture/frontend-to-backend-dependency-map.md](../architecture/frontend-to-backend-dependency-map.md).

## 1. The dispatcher has grown past the recorded catalogue

`api/_lib/dbActions.ts` declares **143 actions** at this ref. The existing catalogue document records **124**. The difference is not a typo: 19 actions exist in the code and are absent from the document.

| Missing from the catalogue document | Count | Handler evidence |
|---|---|---|
| `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` | 5 | `ideasPage`, `ideaGet`, `ideaSave`, `ideaTransition`, `ideaConvert` in `api/_lib/db.ts`; `api/_lib/ideas.ts`; migration `0034_ideas` |
| `workflow-template-list`, `workflow-validation-template`, `workflow-template-create`, `workflow-template-revise`, `workflow-template-publish`, `workflow-start`, `workflow-instance-get`, `workflow-transition`, `workflow-complete`, `workflow-approval-request`, `workflow-approval-decide`, `workflow-control`, `workflow-assignment-set`, `workflow-reopen` | 14 | one workflow handler behind the case block; API tokens are refused with `403` before it runs; migration `0036_workflow_foundation` |

Consequence: **the API contract documents cannot be used as the parity baseline until they are regenerated.** `npm run contract:api` / `contract:verify` read the code, so they are the ones to trust; the markdown catalogue is behind.

## 2. Action groups at this ref

Counted by action prefix from `DB_ACTIONS`. Eleven single actions are listed separately because they belong to no prefix group.

| Group | Count | Representative actions | Owning app (proposed) | Notes |
|---|---|---|---|---|
| `social-*` | 26 | accounts, oauth-start, calendars, generate-step, post-approve/schedule/publish, replies, reply-send, metrics-sync, ads-sync, report | growth-operations | provider callbacks and the cron worker call the same handlers |
| `assistant-*` | 25 | models, settings, provider-*, chat, proposals, proposal-decide/apply, skills, eval-* | decision required (screen); backend owns the capability | `assistant-propose` is the API-token entry point; a token cannot apply a proposal |
| `workflow-*` | 14 | template list/create/publish, start, transition, complete, approval-*, control, reopen | backend (runtime); UI not implemented | signed-in session only; tokens refused |
| `chatbot-*` | 12 | list, whatsapp-connect, telegram-connect, meta-link, save, answers, test, thread, staff-send | growth-operations | API tokens refused |
| `website-*` | 8 | pricing-public (GET), pricing-admin/save/history/access, addons-admin/save/history | commercial-hub (proposed) | `website-pricing-public` is a public GET; the rest are admin-gated by `PRICING_ADMIN_UIDS` |
| `work-*` | 5 | matching, post-add/status/remove, profile-save | growth-operations (proposed) | |
| `job-*` | 5 | jobs, get, create, step, stop | backend (execution) | |
| `idea-*` | 5 | ideas-page, get, save, transition, convert | venture-studio | the newest domain; see §1 |
| `competitor-*` | 5 | overview, page, detail, capability-coverage, compare | market-research | |
| `comms-*` | 5 | ingest, queue, results, timeline, log | backend (ingest) + crm-sales (timeline) | ingest/queue/results are server- or integration-facing |
| `channel-feed*` | 5 | feeds, add, remove, rotate, sync | growth-operations | public feed route is separate (`/api/channels/feed`) |
| `campaign-*` | 5 | signals, save, get, approve, (campaign list) | growth-operations | |
| `prospect-*` | 3 | overview, list, stage | crm-sales | |
| `icp-*` | 3 | profiles, profile-save, profile-delete | growth-operations | |
| `api-token*` | 3 | tokens, mint, revoke | packages/permissions + backend | a token cannot mint or revoke tokens |
| `template*` | 2 | templates-list, templates-sync | growth-operations | |
| single | 11 | `dashboard`, `companies-page`, `contacts-page`, `board`, `query`, `get`, `count`, `write`, `global-search`, `notifications`, `market-insights`, `offer-sources` | crm-sales / market-research / shared api-client | `query`/`get`/`count`/`write` are the generic adapter operations every screen uses |

## 3. Authorization shape (as implemented)

| Path | Identity source | Notes |
|---|---|---|
| `POST /api/db/<action>` | Firebase ID token, verified server-side | workspace is derived from the verified identity, never from the request body |
| `POST /api/db/<action>` with `Bearer aqc_…` | API token: hashed, resolved, checked against an action allow-list and scope | tokens are refused for chatbot actions, workflow actions and proposal apply |
| `GET /api/db/website-pricing-public` | none | public read of pricing, no admin history |
| `GET /api/v1/openapi.json` | none | the served contract |

Per-handler authorization branches and their negative tests are **not** fully recorded; that remains open in [security/action-level-authorization-matrix.md](../security/action-level-authorization-matrix.md). This inventory does not claim otherwise.

## 4. Non-DB endpoints

| Endpoint | Adapter(s) | Purpose | Owning surface after migration |
|---|---|---|---|
| `GET /api/health` | Vercel + Express | liveness, static body | backend (unchanged) |
| `GET /api/ready` | Express | bounded dependency readiness | backend (unchanged) |
| `GET /api/metrics` | Express | Prometheus text; `METRICS_TOKEN` or loopback only | backend + `packages/telemetry` |
| `GET /api/v1/openapi.json` | both | served contract | backend |
| `POST /api/sheets/fetch` | both | fetch a public Google Sheet for import | backend; called by the import engine |
| `POST /api/email/send` | both | transactional email via Resend, with `mailto` fallback | backend |
| `GET /api/social/oauth` | both | Meta OAuth return; state is signed, no session needed | backend |
| `POST /api/social/data-deletion` | both | Meta data-deletion callback | backend |
| `GET /api/cron/social` | Vercel cron (daily 16:00) + Express | scheduled publishing worker | backend |
| `GET /api/channels/feed` | Vercel cron (03:15 + every 15 min retry) + Express | public tokenized feed and sync | backend |
| `POST /api/webhooks/meta` | both | Meta webhooks (Facebook/Instagram/WhatsApp) | backend |
| `POST /api/webhooks/telegram` | Express route; Vercel rewrite to `/api/webhooks/meta` | Telegram bot updates | backend |
| `POST /api/webhooks/resend` | both | email delivery events, signature-verified | backend |

Every one of these must keep its exact path. They are registered with external providers (Meta, Telegram, Resend, Vercel cron) and a path change is an external contract break, not an internal refactor.

## 5. What the apps must consume

- **One** `packages/api-client` that speaks `/api/db/<action>` and the non-DB endpoints. Apps must not construct URLs themselves.
- **One** `packages/contracts` generated from the 143 actions, replacing today's markdown catalogue as the parity source.
- Per-app permission scopes derived from `lib/apiTokenScopes.ts` and the action allow-list, not invented.
- The generic adapter (`query`/`get`/`count`/`write`) stays available while screens migrate, because roughly half the screens still use it.
