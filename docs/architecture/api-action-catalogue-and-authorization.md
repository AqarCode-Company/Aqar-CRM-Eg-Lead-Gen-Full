# API Action Catalogue and Authorization Boundaries

**Source baseline:** `main` @ `0a119a513f652ecd46b640f83cf216ffa1f3b042`  
**Primary sources:** `api/db/[action].ts`, `api/_lib/db.ts`, `api/_lib/dbActions.ts`, `api/_lib/tokenAuth.ts`.  
**Status:** Action catalogue grouped by actual dispatcher cases. This is not yet a completed role/permission matrix; each domain-specific handler still needs its own authorization branch and negative tests recorded.

## 1. Request dispatcher

All `/api/db/<action>` requests are served by the shared Vercel function `api/db/[action].ts`. Except for the public GET pricing route, the adapter requires POST, reads JSON and delegates to `handleDbAction`. The action allow-list in `dbActions.ts` is checked against the dispatcher by tests; `db.ts` remains the execution source of truth.

```mermaid
flowchart TD
  A[HTTP request /api/db/action] --> B[Extract action]
  B --> C{Public website pricing GET?}
  C -->|Yes| D[Read public-safe pricing and add-ons]
  C -->|No| E{POST?}
  E -->|No| F[405]
  E -->|Yes| G[Read JSON body]
  G --> H[handleDbAction]
  H --> I{Bearer aqc_ token?}
  I -->|Yes| J[Hash and resolve token]
  J --> K[Check action allow-list and scope]
  K -->|Denied| L[401 or 403]
  K -->|Allowed| M[Workspace identity from token]
  I -->|No| N[Verify Firebase ID token]
  N --> O{Authenticated?}
  O -->|No| P[401]
  O -->|Yes| Q[Resolve AuthUser]
  M --> R[Dispatch action]
  Q --> R
  R --> S[Domain handler / scoped DB operation]
  S --> T[Normalize result or safe error]
  T --> U[JSON response]
```

## 2. Actual dispatcher action groups

The following groups reflect the action names present in `DB_ACTIONS` and the corresponding cases in `handleDbAction`.

| Bounded context | Action names | Handler boundary |
|---|---|---|
| Public website pricing | `website-pricing-public` | Public GET handler; no admin history |
| Website pricing and add-ons | `website-addons-admin`, `website-addons-save`, `website-addons-history`, `website-pricing-access`, `website-pricing-admin`, `website-pricing-save`, `website-pricing-history` | Pricing/add-on admin modules; permission/token context passed explicitly |
| Chatbot administration | `chatbot-list`, `chatbot-whatsapp-connect`, `chatbot-telegram-connect`, `chatbot-meta-link`, `chatbot-save`, `chatbot-details`, `chatbot-answer-save`, `chatbot-answer-delete`, `chatbot-test`, `chatbot-thread`, `chatbot-resume`, `chatbot-staff-send` | Chatbot action dispatcher; API tokens explicitly refused |
| Generic CRM data | `query`, `contacts-page`, `companies-page`, `get`, `count`, `write`, `board`, `dashboard`, `global-search`, `notifications` | Shared DB query/write functions |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-capability-coverage`, `competitor-compare`, `market-insights` | Competitor query handlers |
| Assistant providers/settings/chat | `assistant-models`, `assistant-settings`, `assistant-provider-test`, `assistant-provider-save`, `assistant-provider-options`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-retest`, `assistant-provider-probe`, `assistant-settings-update`, `assistant-chat` | Assistant module |
| Assistant proposals | `assistant-propose`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply` | Token submission and signed-in review/apply paths; token cannot apply |
| Communications | `comms-ingest`, `comms-queue`, `comms-results`, `comms-timeline`, `comms-log` | Communication event/outbox module |
| Campaigns and ICP | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaigns`, `campaign-get`, `campaign-approve`, `offer-sources` | Campaign module |
| Message templates | `templates-list`, `templates-sync` | WhatsApp provider template sync/read module |
| Prospect qualification | `prospects-overview`, `prospects-list`, `prospect-stage` | Prospect qualification module |
| Channel calendar feeds | `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` | Channel feed module |
| Work matching | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | Work matching module |
| Extraction jobs | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | Job module |
| Assistant enrichment and skills | `assistant-enrich-company`, `assistant-skills`, `assistant-skill-get`, `assistant-skill-save`, `assistant-skill-enable`, `assistant-skill-delete`, `assistant-skill-import`, `assistant-eval-start`, `assistant-eval-step`, `assistant-eval-history` | Enrichment, skill registry and evaluation modules |
| API token lifecycle | `api-tokens`, `api-token-mint`, `api-token-revoke` | Token management module; token itself cannot mint or revoke tokens |
| Social accounts and OAuth | `social-accounts`, `social-account-save`, `social-account-connect`, `social-account-disconnect`, `social-oauth-start`, `social-oauth-complete` | Social account and OAuth modules |
| Social planning/publishing | `social-calendars`, `social-calendar-get`, `social-calendar-create`, `social-generate-step`, `social-post-update`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-publish`, `social-tick` | Social calendar and publisher modules |
| Social engagement/analytics | `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-save`, `social-reply-send`, `social-reply-ignore`, `social-metrics-sync`, `social-ads-sync`, `social-report`, `social-market` | Social inbox, reply, metrics, ads and report modules |

## 3. API token security model

Bearer tokens use the `aqc_` prefix, are hashed with SHA-256 for lookup, resolve to exactly one workspace and a fixed scope set, and are checked on each request. Revoked tokens stop working on the next call because resolution requires `revoked_at is null`. The token is not a general-purpose user session.

```mermaid
flowchart TD
  A[Authorization Bearer aqc_token] --> B[Extract token]
  B --> C[SHA-256 hash]
  C --> D[Lookup non-revoked token and update last_used_at]
  D --> E{Token found?}
  E -->|No| F[401]
  E -->|Yes| G[Resolve workspace and scopes]
  G --> H[Resolve action or collection requirement]
  H --> I{Action supported for tokens?}
  I -->|No| J[403]
  I -->|Yes| K{Required scope present?}
  K -->|No| L[403]
  K -->|Yes| M[Execute within token workspace]
```

### Verified token restrictions

- Supported scopes include read scopes for companies, contacts, opportunities and competitors; proposal read/create; assistant chat; and communication write/queue.
- Generic `query`, `get` and `count` actions resolve scope through an explicit collection allow-list.
- Chatbot administration explicitly refuses API-token callers.
- An API token may submit an assistant proposal but cannot decide or apply it.
- Token management actions are not exposed to API tokens; mint/revoke requires a signed-in Firebase session with verified email.
- Mint returns the raw `aqc_` secret once to the authenticated caller; the database stores the SHA-256 hash and display prefix, not the recoverable secret. Never log or persist the raw response token.
- The base `api_tokens` table has no `created_by` column; do not claim that the creator is persisted in that row. Confirm any separate audit-log attribution before relying on it.
- OAuth callback is a browser redirect, not an API-token operation.

### Required security tests

- Invalid, expired/revoked and malformed tokens.
- Token from workspace A attempting to access workspace B.
- Valid token with missing scope.
- Token action not present in the allow-list.
- Generic collection not present in the collection allow-list.
- Token attempts to apply an assistant proposal, manage providers, access chatbot administration or mint/revoke tokens.
- Revocation takes effect immediately on the next request.
- No raw token value appears in DB rows, logs, audit details or API responses.

## 4. Authorization matrix still to be completed

For every action above, add one row with:

| Required field | What must be recorded |
|---|---|
| Action | Exact string dispatched in `db.ts` |
| Entry point | Frontend service caller, webhook, cron or external integration |
| Identity mode | Firebase session, API token, provider webhook secret/signature, cron secret, public |
| Workspace resolution | Exact trusted source of workspace ID |
| Permission | Role/ownership/token scope or explicit admin check |
| Record scope | Every read/write predicate and related-record workspace join |
| Data impact | Tables read/written and whether transaction is used |
| Side effects | Provider calls, email, social post, webhook response, background job |
| Idempotency | Request/event key and duplicate behavior |
| Tests | Positive, unauthenticated, cross-workspace, forbidden, invalid input, retry/concurrency |

Do not infer that authentication automatically implies authorization. The dispatcher authenticates the caller, but each domain's record-level checks still need to be traced and tested.

## 5. Important exceptions outside the generic DB action endpoint

- `GET /api/db/website-pricing-public`: public-safe pricing read.
- `POST /api/webhooks/meta`: Meta and Telegram webhook adapter; Telegram uses its configured secret header and Meta has its own handshake/signature flow.
- `GET|POST /api/cron/social`: cron-secret-only publisher for posts already approved and due.
- `/api/channels/feed`: tokenized outbound ICS read, or cron-secret inbound feed sync when no token is supplied.
- `/api/social/oauth`: browser OAuth callback flow.
- `/api/health`, `/api/ready`, `/api/metrics`: operational endpoints; inspect exposure and authentication requirements separately.
- `GET /api/v1/openapi.json`: public API contract document; mounted in both Express and Vercel adapters.
- `/api/email/send`, `/api/sheets/fetch`: dedicated handlers with their own validation/auth contracts.

These must be included in the endpoint authorization inventory; the DB action allow-list does not cover them.

## 6. Phase 0 acceptance criteria

- [ ] Every listed DB action has a completed authorization row.
- [ ] Every non-DB endpoint has a completed identity/trust-boundary row.
- [ ] Every data read/write is tied to a workspace predicate or a documented public/system exception.
- [ ] Every outbound side effect has retry, idempotency and failure behavior documented.
- [ ] Every security claim has a corresponding test or is explicitly marked unverified.
- [ ] The route-to-service-to-action map is complete and checked against the actual React route registry.
