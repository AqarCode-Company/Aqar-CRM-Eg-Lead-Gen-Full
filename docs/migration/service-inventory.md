# Service Inventory

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** `src/services/*` with the action literals each module passes to `callApi`, cross-checked against [api/_lib/dbActions.ts](../../api/_lib/dbActions.ts) and [frontend-to-backend-dependency-map.md](../architecture/frontend-to-backend-dependency-map.md).
- **Status:** every module under `src/services` is listed. The action column is what the module actually passes, not what the catalogue claims.

## The transport

`src/services/pgClient.ts` is the single transport. It presents a Firestore-shaped API (`collection`, `doc`, `query`, `where`, `orderBy`, `getDocs`, `setDoc`, `updateDoc`, `deleteDoc`, `writeBatch`, `serverTimestamp`) and translates each call into an authenticated `POST /api/db/<action>` with the Firebase ID token, plus a small `callApi(action, body)` escape hatch used by feature services for named actions.

Two consequences for the migration:

1. **`pgClient` is the natural `packages/api-client`.** It already owns authentication, error normalisation and the retry/abort behaviour. It must not be re-implemented per app.
2. **The Firestore-shaped surface is a compatibility layer, not a data model.** Next.js server components cannot use it (it needs a browser ID token), so every screen that reads data on the server today would need a different path. Today all reads happen client-side after `ensureWorkspaceAndSeed`; that is a migration decision, not an inventory one.

## Modules

| Module | Responsibility | Named actions it calls | Destination | Notes |
|---|---|---|---|---|
| `pgClient.ts` | transport: query, get, count, write, batch, `callApi` | all generic ops (`query`, `get`, `count`, `write`) | `packages/api-client` | the only module allowed to talk to `/api/db` |
| `crmService.ts` | companies, contacts, opportunities, activities, dashboard, reference data, audit reads | `dashboard`, `companies-page`, `contacts-page`, `board`, `global-search`, `notifications` + generic CRUD | crm-sales (features) / `packages/api-client` (transport) | largest module; carries most of the CRM surface |
| `commsService.ts` | communication timeline and log | `comms-timeline`, `comms-log` | crm-sales | server also ingests via `comms-ingest`/`comms-queue`/`comms-results` |
| `prospectService.ts` | prospect overview, list, stage | `prospects-overview`, `prospects-list`, `prospect-stage` | crm-sales | |
| `importService.ts` | CSV/XLSX/Sheets import, mapping templates, batches | generic CRUD + `POST /api/sheets/fetch` | shared import engine + growth-operations screen | parsing workers: `lib/csvParse.worker.ts`, `lib/xlsxParse.worker.ts` |
| `competitorService.ts` | competitor directory/detail/compare/insights | `competitor-overview`, `competitor-compare`, `market-insights` + generic CRUD | market-research | |
| `competitorImportService.ts` | competitor import pipeline | generic CRUD | market-research | shares `importService` mapping |
| `competitorAudit.ts` | competitor audit helpers | — (helper) | market-research | not a transport |
| `ideaService.ts` | idea capture, lifecycle, conversion | `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` | venture-studio | these five actions are **missing from the API catalogue document** (see api-action-catalogue.md) |
| `campaignService.ts` | campaigns, ICP, offer sources, signals, approval | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaign-approve`, `offer-sources` | growth-operations | |
| `socialService.ts` | accounts, OAuth, calendars, generation, approval, scheduling, publishing, replies, metrics, ads, report | `social-*` (accounts, oauth-start, calendars, generate-step, post-*, publish, replies, reply-*, metrics-sync, ads-sync, report) | growth-operations | provider callbacks handled server-side |
| `chatbotService.ts` | chatbot accounts/bots/answers/conversations, staff send, WhatsApp/Telegram/Meta connect | `chatbot-*` (12 actions) | growth-operations | |
| `templateService.ts` | WhatsApp message templates | `templates-list`, `templates-sync` | growth-operations | syncs from the provider |
| `channelService.ts` | channel feeds: add, remove, rotate, sync | `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync`, `channel-feeds` | growth-operations | public feed served by `/api/channels/feed` |
| `workMatchingService.ts` | work posts, match profile, results | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | growth-operations | |
| `jobsService.ts` | extraction/background jobs | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | backend (execution) + decision required (screen) | |
| `assistantService.ts` | assistant chat, providers, models, skills, evaluations, proposals, API tokens | `assistant-*`, `api-token-*` | backend + decision required (screen) | proposals are internal AI change proposals |
| `proposalApplyService.ts` | applies an approved assistant proposal transactionally | `assistant-proposal-apply` path | backend | server-side transaction, no direct table writes from the client |
| `seedService.ts` | workspace bootstrap and demo seeding | `ensureWorkspaceAndSeed` → bootstrap actions | backend | runs before every authenticated screen |
| `seedRegions.ts` | reference region data used by seeding | — (data) | backend | |
| `auditService.ts` | audit log helpers | generic reads | backend + per-app UI | |
| `firestoreHelpers.ts` | helpers over the Firestore-shaped adapter | — (helper) | `packages/api-client` | naming is historical |

## Module count

22 non-test modules under `src/services`, of which 3 are helpers (`competitorAudit`, `firestoreHelpers`, `seedRegions`) and 1 is the transport (`pgClient`). The remaining 18 are domain services.

## Gaps

| Gap | Effect on the migration |
|---|---|
| `crmService.ts` serves eight screens and five domains. | It cannot be moved into one app unchanged; it must be split along the domain lines in [app-ownership-matrix.md](app-ownership-matrix.md) without changing any call signature the screens rely on. |
| Several services call named actions *and* generic CRUD for the same domain. | The shared `api-client` must expose both shapes during the migration window, or screens break. |
| `pgClient` needs a browser ID token. | Server-side rendering of data-bearing screens is impossible without a new server-to-server credential path. Any App Router server component that reads business data is a **new capability**, not a migration. |
| `ideaService` actions are absent from the catalogue document. | Contract generation (`npm run contract:api`, `contract:verify`) may already disagree with the document; verify before using either as the parity baseline. |
