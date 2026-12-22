# Migration Domain Dependencies and Contracts

**Baseline:** `main` at `2c77acb` (2026-12-20). Source evidence is in the linked frontend dependency map, domain ownership matrix, handlers, services, and migrations.

**Status:** Architecture inventory for Issue #201. It defines current dependencies and target boundaries; it does not authorize code movement, schema changes, a new service, or pnpm/workspace work.

## Architecture decision baseline

- The current backend is a modular monolith. Express and Vercel adapters call shared modules in `api/_lib/`; PostgreSQL access stays server-side.
- Keep that backend and its HTTP contracts while frontend routes move. No repository evidence justifies splitting backend domains into separately deployed services.
- The seven named business applications are ownership boundaries. The number of deployments is unresolved. **Recommended first migration shape:** one Next.js App Router application with route groups for the seven business apps and shared Platform packages, preserving current URLs. Separate deployables require an explicit operations, identity, and data-access decision.
- Platform packages own cross-cutting mechanisms. They do not become a business application and must not own or duplicate business entities.

## Domain and data ownership edges

| Owning application / domain | Canonical data and current handler boundary | Cross-domain dependencies that must remain explicit |
|---|---|---|
| CRM & Sales | `crm.companies`, `contacts`, `opportunities`, `pipeline_stages`, `activities`, attachments, references and workspace. `crmService`, `prospectService`, CRM actions in `api/_lib/db.ts`. | Company is the canonical organization record. Contacts, activities and communications refer to CRM records. Ideas and market intelligence may reference a Company; those references must stay tenant-qualified. |
| Venture Studio | `crm.ideas`; `ideaService.ts` and `api/_lib/ideas.ts`. | Ideas reference workspace-owned sectors/companies and can convert to an Opportunity. Conversion is an explicit server action; do not merge Idea and Opportunity lifecycles. |
| Market Research | Competitors and their subrecords, evidence sources, needs, pains, findings; competitor services and SQL modules. | A competitor may be linked to a CRM Company, but remains a distinct entity. Evidence provenance belongs to `EvidenceSource`; do not turn findings into an unowned research-project aggregate. No ResearchProject lifecycle is implemented. |
| Solution Studio | No current Solution table, service, handler, route, or feature was found in the inspected source/migration scope. | Future Solution ownership and its links to Idea, validated pain, and Opportunity require a separate domain decision. Do not map evidence or an Idea into a Solution by similarity of name. |
| Commercial Hub | `website_pricing_plans`, pricing history and add-ons; `websitePricing.ts`, `websiteAddons.ts`; website kit/quote UI. | The quote builder reads public pricing. No persisted CommercialProposal aggregate or proven Company/Opportunity binding was found. An Opportunity is not itself a proposal. |
| Growth & Operations | Imports/mappings, campaign and ICP, jobs, social/chatbot/templates, channel feeds, work matching, reports, admin settings and assistant administration. | Campaign signals use CRM/company context; social publishing and replies depend on provider connections and templates; imports can write existing CRM/research data. Assistant proposals that affect Companies use the explicit proposal-apply handler. |
| Delivery & Success | No dedicated customer-success/support case domain or route was found. | Activities, communications, jobs, and channels have existing owners and cannot be reassigned as a substitute for a delivery/case aggregate. A future handoff needs an explicit owning record and access model. |

The exact current route-to-feature and service/action list is maintained in [Frontend-to-Backend Dependency Map and Migration Feature Inventory](../frontend-to-backend-dependency-map.md). The ownership table is maintained in [Domain and Business-Application Ownership Matrix](../domain-ownership-matrix.md).

## Shared Platform package contracts

| Capability | Contract the migration must preserve | Current evidence |
|---|---|---|
| Identity and tenant context | Firebase ID token or scoped API token reaches the server; server derives workspace identity and validates record relationships. Browser route visibility is not authorization. | `src/firebase/AuthProvider.tsx`, `src/services/pgClient.ts`, `api/_lib/db.ts`, `api/_lib/tokenAuth.ts` |
| API client and domain contracts | Preserve `/api/db/:action`, request/response/error semantics, cancellation, and the generic Firestore-shaped adapter until callers have been individually migrated and tested. Do not let a Server Component query Postgres directly. | `src/services/pgClient.ts`, `api/db/[action].ts`, `api/_lib/dbActions.ts`, `api/_lib/db.ts` |
| UI, shell, and navigation | Shared controls, focus/keyboard patterns, authenticated shell, command palette, Quick Add entry, reminders, and global assistant widget keep one implementation owner. Business components stay with their app. | `src/components/ui/`, `src/components/layout/AppShell.tsx`, `src/App.tsx` |
| Locale and direction | App routes have Arabic/English message catalogs and locale-driven document `lang`/`dir`. The public legal components are currently Arabic-only and `PublicShell` hardcodes RTL; do not infer English legal copy from app locale support. Preserve the existing legal content and record any translated/legal-content change as separately approved scope. | `src/i18n/I18nContext.tsx`, `src/i18n/ar.json`, `src/i18n/en.json`, `src/legal/*.tsx`, `src/components/layout/PublicShell.tsx` |
| Provider adapters | Provider credentials and side effects stay server-side behind existing handlers, with their existing authorization, retries, webhook verification, and idempotency. | `api/_lib/providers.ts`, `api/_lib/social*`, `api/_lib/comms.ts`, `api/_lib/webhooks.ts`, `api/_lib/assistant.ts` |
| Workflow runtime | Keep the workflow engine as a shared backend capability until a domain-owned feature calls it; there is no current workflow route/designer. | `api/_lib/workflows.ts`, `api/_lib/workflowMachine.ts`, workflow action definitions |

## HTTP, provider, and background dependencies

| Boundary | Current purpose | Migration contract / gap |
|---|---|---|
| `POST /api/db/:action` | Authenticated named domain actions and generic CRUD/query operations | Keep the handler boundary and action authorization; inventory call sites before changing DTOs or generic collection semantics. |
| `GET /api/db/website-pricing-public` | Public quote/pricing read | Preserve public, unauthenticated behavior and cache policy without widening admin actions. |
| `/api/sheets/fetch` | Public Google Sheets fetch used by imports | Preserve validation and outbound-fetch protections; importing a sheet is not permission to expose arbitrary server fetch. |
| `/api/email/send` and Resend webhooks | Outbound email and delivery events | Preserve sender authorization, provider outcome handling, webhook signature validation, and communication audit. |
| `/api/social/oauth`, `/api/webhooks/meta`, `/api/webhooks/resend` | OAuth return and provider event intake | Preserve callback URLs/state, signatures, idempotency, and provider account/workspace binding. |
| `/api/channels/feed` | Tokenized channel/calendar feed and sync surface | Preserve public token semantics and feed rotation/revocation behavior. |
| `/api/cron/social` and chatbot delivery handlers | Scheduled social publishing and bot operations | Keep execution server-side; preserve concurrency claims, retry policy, rate limits, and observability. |
| `/api/v1/openapi.json`, `/api/health`, `/api/ready`, `/api/metrics` | API documentation and operational endpoints | Keep public/API documentation distinct from user business routes. `server.ts` and Vercel route adapters must be checked for parity; readiness/metrics have runtime-specific exposure. |
| AI providers | Gemini/OpenRouter and configured assistant providers | Provider secrets, model tests, and generation remain server-only. Keep proposals distinct from applied domain writes. |
| Firebase Auth | Browser login/session plus server token verification | Next server rendering must not trust a client-only auth state; session handoff and verified workspace identity need an implementation design and tests before route migration. |
| PostgreSQL / Neon | Authoritative application persistence via `pg` | Existing migrations and `workspace_id` ownership remain authoritative. This inventory does not add a migration or authorize a new ORM/data layer. |

### Provider inventory

These names are sourced from the current server modules and repository integration docs. They are adapters/dependencies, not direct frontend packages.

| Provider / external system | Current product use | Owning contract |
|---|---|---|
| Firebase Authentication | User login and ID-token verification; emulator support for local development | Shared Platform identity |
| Neon PostgreSQL | CRM, research, Ideas, pricing, operations and audit persistence through `pg` | Existing backend/domain handlers |
| Meta Graph APIs | Social account OAuth, publishing, analytics/ads, replies/inbox, and Meta chatbot/data-deletion callbacks | Growth & Operations feature handlers; callbacks remain server-side |
| Telegram Bot API | Chatbot connect/delivery and webhook ingress. Vercel rewrites `/api/webhooks/telegram` to `/api/webhooks/meta`; that handler dispatches requests carrying `x-telegram-bot-api-secret-token` to `handleTelegramWebhook`. Express also mounts `/api/webhooks/telegram`. | Growth & Operations chatbot journey; server handler owns bot token and webhook verification |
| Resend | Transactional email dispatch and provider webhook results | CRM communications behavior via shared server integration |
| Google Sheets | Sheet data fetch for import workflows | Growth & Operations import UX via `/api/sheets/fetch` |
| OpenAI-compatible AI providers (including OpenRouter and configured endpoints) | Assistant chat, content generation, proposals, skills/evaluations and related operations | Growth & Operations user journey; Shared Platform provider adapters and secret storage |

`docs/modules/ai-assistant.md`, `api/_lib/providers.ts`, `socialGraph.ts`, `telegramChatbot.ts`, `apiHandlers.ts`, `webhooks.ts`, and the route files are the implementation evidence. Provider availability, account entitlements, and external callback registration are deployment/runtime questions and are not proved by static source.

The declared `@google/genai` dependency and `GEMINI_API_KEY` setting have no verified import/use in `src/`, `api/`, or `scripts/` at this baseline. Record them as an unused declaration, not as a live Gemini adapter; do not delete them during a UI migration without a separate dependency decision.

### Credential and failure boundaries

Credential names below identify ownership only; secret values are never part of this inventory.

| Integration | Configuration / credential owner | Current failure or security behavior to preserve |
|---|---|---|
| Firebase Authentication | `VITE_FIREBASE_*`; server verification uses `FIREBASE_API_KEY` | Unauthenticated requests return 401; misconfiguration reaches the auth-not-configured state. Server identity is verified per request. |
| Neon PostgreSQL | Server-only `DATABASE_URL` | Readiness reports a failed dependency without leaking host or driver details. |
| OpenRouter / configured OpenAI-compatible provider | Per-workspace provider key sealed with `ASSISTANT_ENCRYPTION_KEY` | Provider failures are typed and surfaced to the UI; credentials stay server-side. |
| Meta Graph APIs | `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_VERIFY_TOKEN`, `META_GRAPH_VERSION` | Preserve signed OAuth state, webhook verification, token-expiry/rate-limit handling, and workspace binding. |
| Telegram Bot API | Per-workspace bot token, sealed | Verify `x-telegram-bot-api-secret-token` before accepting webhook work. |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET` | Preserve webhook signature validation; when sending is unconfigured, retain the `mailto` fallback and audit outcome. |
| Google Sheets | Public documents only; no provider credential | Keep outbound-fetch validation and typed fetch failures. |
| S3-compatible object storage | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | All five settings are required together. If unavailable, media persistence is skipped while the message record is still stored. |

### Scheduled and test-only integrations

| Schedule / runtime | Work | Migration contract |
|---|---|---|
| Vercel, daily 16:00 | `/api/cron/social` | Preserve server-side scheduled publishing and its concurrency/retry behavior. |
| Vercel, daily 03:15 | `/api/channels/feed` | Keep the declared feed maintenance schedule and token behavior. |
| Vercel, every 15 minutes | `/api/channels/feed` channel-sync retry | Preserve retry idempotency and observability. |
| GitHub Actions, nightly 02:00 | Full E2E journey | Keep as repository automation; it is not a customer workflow. |
| GitHub Actions, weekly Monday 04:43 | CodeQL | Keep security scanning distinct from runtime providers. |
| Test rig | Firebase Auth emulator, disposable PostgreSQL 16, Chrome/Puppeteer and axe | Test-only dependencies; never route production traffic to them. |

Vercel hosts the current single app and serverless endpoints; GitHub Actions owns CI, E2E, accessibility, CodeQL, release, labels, skills-index, and the manually confirmed database migration workflow. Neither is a business-app provider. A preview deployment is not proven by source configuration alone.

Telegram routing is implemented in both runtimes: `server.ts` mounts `/api/webhooks/telegram`, while `vercel.json` rewrites that public path to `api/webhooks/meta.ts`, which dispatches Telegram requests by the secret header. Static source confirms the adapters, not that a deployed Telegram callback is registered or that a live provider request succeeds; keep those as runtime verification items before cutover.

## Open dependency decisions

1. Should each business app be a route group in one Next.js deployment or an independently deployed frontend? Answered on 2026-12-22: route groups in one app, one Vercel project (D-009 in `docs/decisions/decision-log.md`; the topology and the switchover are in `docs/deployment/overview.md`). The seven directories under `apps/` are ownership boundaries, not deployments. What remains open is each app's build and environment configuration, which `devops-vercel` states.
2. What record-level access model will govern confidential client research? Current workspace authorization is not proof of client/team-level authorization.
3. Is the website quote a transient calculation only, or must it become a persisted, versioned CommercialProposal linked to a Company/Opportunity? Source does not prove the latter.
4. Which domain will own actual solution design and delivery/support work? The current source has no dedicated app/domain; do not invent one during migration.
5. Which API routes must be deployed on Vercel versus Express, and what deployed callback and exposure behavior must be verified for Telegram, readiness, and metrics?
6. Which existing files/components are genuinely orphaned? Static references and one E2E journey do not prove that no external link or operator workflow uses them.

## Evidence and limits

Current observations come from source, migrations, tests, and current architecture documents. No hosted customer data or production schema was queried. This is not a complete runtime authorization audit, provider certification, performance study, or production route telemetry report. Those remain explicit later-phase checks in the [migration acceptance matrix](acceptance-matrix.md).
