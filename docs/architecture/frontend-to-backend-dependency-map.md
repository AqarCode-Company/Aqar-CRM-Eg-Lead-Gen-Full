# Frontend-to-Backend Dependency Map

**Audit ref:** `0a119a513f652ecd46b640f83cf216ffa1f3b042`  
**Scope:** React route registration and screen composition, frontend service modules, DB action catalogue/dispatcher, persistence adapter, and non-DB HTTP calls.  
**Status:** Evidence-backed first pass; not yet a proof that every call path, SQL table, or runtime mount has been exhaustively traced.

## 1. Executive architecture

The application is a React 19 SPA with route state managed in `src/App.tsx` (not a file-system router). Most authenticated data access follows this path:

```mermaid
flowchart TD
  Screen[React route / feature screen] --> Service[src/services/*]
  Service -->|callApi(action)| Client[src/services/pgClient.ts]
  Service -->|Firestore-shaped query API| Client
  Client -->|Firebase ID token| DbRoute[/api/db/:action]
  DbRoute --> Dispatcher[api/_lib/db.ts]
  Dispatcher --> Guards[Authentication / action scope / workspace checks]
  Dispatcher --> Domain[Domain handlers and query builders]
  Domain --> PG[(PostgreSQL / Neon)]
  Domain --> Providers[Meta / Resend / AI / Sheets / other providers]
```

Important implementation detail: `pgClient.ts` preserves a Firestore-compatible programming interface (`collection`, `doc`, `query`, `getDocs`, `writeBatch`, etc.) but sends authenticated requests to `/api/db/*`. It is an adapter, not a browser-side database connection. The backend persists to PostgreSQL.

The server exposes two runtime adapters (Express in `server.ts`, Vercel functions in `api/`) that converge on shared `api/_lib/*` code. `assistant-chat` is a named DB action (and persists assistant messages), not a separate non-DB endpoint. A route/service mapping must therefore distinguish:
- **DB action:** a named POST action dispatched by `api/_lib/db.ts`.
- **Generic data operation:** `query`, `get`, `count`, or `write` issued by the Firestore-compatible adapter.
- **Non-DB endpoint:** a separate `/api/*` handler such as Sheets, OAuth callback, webhook, cron, health, or OpenAPI.

## 2. Route inventory

The route map is explicitly declared in `src/App.tsx` as `ROUTE_PATHS`. It currently contains 19 navigation routes. The same component conditionally renders the screen; company and competitor detail are nested URL states, and website pricing is a nested route state.

| Route key | URL | Screen / route behavior | Main frontend dependency |
|---|---|---|---|
| dashboard | `/` | `DashboardView` | `crmService` |
| prospects | `/prospects` | `ProspectsView` | `prospectService` |
| companies | `/companies` | `CompaniesView`; `/companies/:id` renders `CompanyDetailView` | `crmService`, `commsService` where timeline/comms is mounted |
| contacts | `/contacts` | `ContactsView` | `crmService` |
| opportunities | `/opportunities` | `OpportunitiesView` | `crmService` |
| activities | `/activities` | `ActivitiesView` in activities mode | `crmService` |
| follow-ups | `/follow-ups` | Same `ActivitiesView`, follow-ups mode | `crmService` |
| imports | `/imports` | `ImportsView` | `importService` |
| competitors | `/competitors` | Directory/overview/import/compare/intelligence/insights/settings; `/competitors/:id` detail | `competitorService`, `competitorImportService`, `importService`, `crmService` |
| assistant | `/assistant` | `AssistantView` | `assistantService`, `proposalApplyService` |
| campaigns | `/campaigns` | `CampaignsView` | `campaignService` |
| jobs | `/jobs` | `JobsView` | `jobsService` |
| social | `/social` | `SocialView`; composes panels | `socialService`, `chatbotService`, `templateService`, `campaignService` |
| websites | `/websites` | `WebsitesLanding` composes `WebsitesView` and `QuoteBuilder`; `/websites/pricing` renders `WebsitePricing` | public quote builder reads `GET /api/db/website-pricing-public`; pricing admin uses `pgClient.callApi` for access/history/save/admin actions |
| channels | `/channels` | `ChannelSyncView` | `channelService` |
| matching | `/matching` | `WorkMatchView` | `workMatchingService` |
| reports | `/reports` | `ReportsView` | `crmService`; links to `/api/v1/openapi.json` |
| settings | `/settings` | `SettingsView` | `crmService`, `seedService` |
| style | `/style` | `StyleGuideView` | UI-only / design-system reference |

Additional route-level states:
- Unauthenticated users see `LoginScreen` or `AuthNotConfigured`.
- Public legal pages are lazy-loaded: Privacy Policy, Terms, Data Deletion, and Data Deletion Confirmed. They are not members of the 19 authenticated navigation routes.
- `QuickAddDialog` is mounted by the authenticated shell and calls `crmService`; it is a cross-route workflow, not a standalone route.
- `AssistantWidget` is lazy-loaded by the shell as a cross-route assistant surface.
- `App.tsx` bootstraps workspace and reference data via `seedService.ensureWorkspaceAndSeed` and `crmService.fetchReferenceData` before route data is rendered.

## 3. Route → service → action / persistence map

This table records directly observed imports and service calls. “Generic CRUD” means the service uses the Firestore-compatible adapter; its actual DB action is one of the generic dispatcher operations, rather than a domain-specific action name.

| Feature / route | Service modules | Named DB actions observed | Generic collections / persistence boundary |
|---|---|---|---|
| Dashboard | `crmService` | `dashboard` | CRM aggregate reads and workspace reference data |
| Companies + company detail | `crmService`, `commsService` | `companies-page`, `global-search`, `comms-timeline`, `comms-log` where invoked | Companies, contacts, opportunities, activities, attachments, audit logs; further reference collections are loaded through CRM service |
| Contacts | `crmService` | `contacts-page` | Contacts and linked company context |
| Opportunities | `crmService` | `board` | Opportunities, companies, pipeline stages |
| Activities / follow-ups | `crmService` | Generic CRUD | Activities and company/contact relationships |
| Imports | `importService` | Generic CRUD; public Sheets fetch is separate | Companies, contacts, importBatches, importRows, mappingTemplates |
| Competitor directory/detail/insights/compare | `competitorService`, plus `crmService` for linked company lookup | `competitor-overview`, `competitor-compare`, `market-insights`, plus generic CRUD | Competitors and linked CRM companies; competitor sub-entities are used by import and intelligence flows |
| Competitor import | `competitorImportService`, `importService` | Generic CRUD | importBatches, importRows, competitors, competitorServices, competitorPricingObservations, evidenceSources, competitorEvidenceLinks, mappingTemplates |
| Prospects | `prospectService` | `prospects-overview`, `prospects-list`, `prospect-stage` | Server-side prospect queries operate over CRM company data |
| Assistant | `assistantService`, `proposalApplyService` | `assistant-models`, `assistant-settings`, provider actions, `assistant-chat`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply`, skills/evaluation actions, API-token actions | Assistant settings/providers/proposals/skills/evaluations and API tokens; company updates are applied through the server proposal-apply transaction |
| Campaigns | `campaignService` | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaign-approve`, `offer-sources` | ICP profiles, campaigns, offers and company signals |
| Jobs | `jobsService` | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | Job records and job-specific target/result data |
| Social | `socialService`, `chatbotService`, `templateService`, `campaignService` | Social account/calendar/post/reply/report actions; chatbot actions; `templates-list`, `templates-sync`; campaign signals | Social accounts, calendars, posts, replies, metrics, ads/reporting; chatbot accounts/bots/answers/conversations/messages; message templates |
| Websites pricing | Direct `pgClient.callApi` | `website-pricing-access`, `website-pricing-history`, `website-pricing-save`, `website-pricing-admin` | Website pricing and add-on configuration/history |
| Channels | `channelService` | `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` | Channel feed configuration and sync state |
| Work matching | `workMatchingService` | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | Work posts and matching profile |
| Reports | `crmService` | Generic audit-log query; OpenAPI link | Audit logs and API contract endpoint |
| Settings | `crmService`, `seedService` | Generic CRUD and workspace bootstrap | Workspace plus sectors, countries, regions, pipelineStages, sources, tags |
| Quick Add | `crmService` | Generic CRUD / company write plan | Company and related CRM records |
| Website landing / Style guide | None observed in route component | None observed | Local content / UI primitives |

**Important precision note:** The “collections” column is not a complete physical SQL table list. Some services call domain actions that issue SQL directly; others use a helper whose collection name is passed dynamically. The authoritative physical table/column/foreign-key map remains the migration inventory plus the server SQL. Do not infer a table is unused from the absence of a literal collection name in a screen.

## 4. API action surface and client coverage

At this audit ref:
- `api/_lib/dbActions.ts` declares 124 DB action identifiers.
- `api/_lib/db.ts` contains 124 matching dispatcher cases.
- The action list is also the contract input used by the OpenAPI generation/verification workflow.
- Frontend calls are a subset: many actions are invoked by feature services; some actions are intentionally server-to-server, webhook, cron, provider callback, or external API operations and therefore do not have a React caller.
- The generic adapter also uses `query`, `get`, `count`, and `write`; these are not business-domain routes and must be traced by collection + operation + authorization rule.

### Named action groups visible from the frontend

| Domain | Action identifiers |
|---|---|
| CRM / workspace | `dashboard`, `companies-page`, `contacts-page`, `board`, `global-search`, `notifications` (verify active caller before marking) |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-capability-coverage`, `competitor-compare`, `market-insights` |
| Prospects | `prospects-overview`, `prospects-list`, `prospect-stage` |
| Campaigns | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaign-approve`, `offer-sources` |
| Assistant | `assistant-models`, `assistant-settings`, `assistant-provider-test`, `assistant-provider-save`, `assistant-provider-options`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-probe`, `assistant-provider-retest`, `assistant-settings-update`, `assistant-chat`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply`, `assistant-skills`, `assistant-skill-get`, `assistant-skill-save`, `assistant-skill-enable`, `assistant-skill-delete`, `assistant-skill-import`, `assistant-eval-start`, `assistant-eval-step`, `assistant-eval-history` |
| API tokens | `api-tokens`, `api-token-mint`, `api-token-revoke` |
| Communications | `comms-timeline`, `comms-log`; ingestion/queue/results are server or integration-facing |
| Templates | `templates-list`, `templates-sync` |
| Channel feeds | `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` |
| Work matching | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` |
| Jobs | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` |
| Chatbot | `chatbot-list`, `chatbot-whatsapp-connect`, `chatbot-telegram-connect`, `chatbot-meta-link`, `chatbot-save`, `chatbot-details`, `chatbot-answer-save`, `chatbot-answer-delete`, `chatbot-test`, `chatbot-thread`, `chatbot-resume`, `chatbot-staff-send` |
| Social | `social-accounts`, `social-account-save`, `social-account-connect`, `social-account-disconnect`, `social-oauth-start`, `social-calendars`, `social-calendar-get`, `social-calendar-create`, `social-generate-step`, `social-post-update`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-publish`, `social-tick`, `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-save`, `social-reply-send`, `social-reply-ignore`, `social-metrics-sync`, `social-ads-sync`, `social-report` |
| Website pricing | `website-pricing-access`, `website-pricing-history`, `website-pricing-save`, `website-pricing-admin`; public quote UI also reads `GET /api/db/website-pricing-public` |

This grouping is a caller-oriented index, not a claim that every listed action is reachable from every workspace role. Authorization is documented separately in the action-level matrix.

## 5. Non-DB endpoint dependencies

These are outside the DB action dispatcher and must not be treated as missing DB actions. **Exception:** `assistant-chat` is a named DB action handled by `handleDbAction` (see Section 4); it is not a non-DB endpoint. The public `GET /api/db/website-pricing-public` is a public read route handled by the DB API adapter, not a non-DB provider endpoint:

| Frontend / external entry | Endpoint | Purpose / dependency |
|---|---|---|
| Imports screen / import service | `POST /api/sheets/fetch` | Fetch public Google Sheet data |

| Reports screen | `GET /api/v1/openapi.json` | Served API contract |
| Social OAuth browser return | `GET /api/social/oauth` | Provider callback; state and account persistence handled server-side |
| Social scheduler | `GET/POST /api/cron/social` | Scheduled publishing worker |
| Channel feeds | `/api/channels/feed` | Public tokenized calendar feed and sync entry |
| Inbound integrations | `/api/webhooks/meta`, Telegram rewrite, `/api/webhooks/resend` | Provider webhook intake |
| Legal data deletion | `/api/social/data-deletion` | Meta data-deletion callback |
| Operational endpoints | `/api/health`, `/api/ready`, `/api/metrics` | Health, readiness, metrics |
| Email / integration utilities | `/api/email/send`, `/api/sheets/fetch` | Email send and sheet import |
| Express runtime | `server.ts` mounts | Must be compared with Vercel route files for parity |

## 6. Cross-cutting dependencies and architectural observations

1. **The route layer is centralized.** Route-to-view mapping, URL parsing, detail IDs, and route state all live in `src/App.tsx`. Adding a feature requires explicit route registration, screen lazy-load, render branch, navigation configuration, and URL handling—not merely creating a view file.
2. **The service boundary is mixed by design.** Some domains use named action APIs; others use the Firestore-shaped generic adapter. Both reach the same authenticated backend, but their authorization and observability paths differ.
3. **A screen is not the same as a domain boundary.** Social composes social publishing, chatbot, templates, and campaign signals. Competitor import composes the competitor import pipeline and shared import mapping. Company detail composes CRM and communication history.
4. **Bootstrap is a hidden dependency of all authenticated screens.** The shell loads workspace and reference data before normal route rendering. Failures here can prevent unrelated features from appearing, even when their own service/API is healthy.
5. **Cross-route UI exists.** Quick Add, Assistant Widget, notifications/command palette and shell navigation can invoke services without being represented as standalone routes. Route-only scans miss these callers.
6. **Direct endpoint use exists.** Website Pricing and Assistant Chat do not exclusively call through a domain service façade; direct calls must be included in future API caller inventories.
7. **The Firestore-compatible adapter can obscure relational semantics.** A collection path such as `workspaces/{workspaceId}/companies` is a compatibility API shape; it does not mean PostgreSQL contains a Firestore-style nested collection. Confirm the actual table and foreign-key semantics in SQL.
8. **External side effects are not captured by route/action mapping alone.** Publishing, email, OAuth, chatbot delivery, cron and webhook flows need provider-level state, retry, idempotency and reconciliation tracing (separate audit docs cover some of this).

## 7. Findings requiring follow-up (do not remediate by assumption)

| ID | Finding | Why it matters | Required evidence / next action |
|---|---|---|---|
| FE-BE-01 | Full component-level caller graph is not yet exhaustive | Shell widgets, dialogs, nested panels and callbacks can call services outside the route's primary screen | Scan every `src/**/*.tsx` import/call site and record component ownership |
| FE-BE-02 | Generic CRUD calls are not yet fully mapped to physical SQL tables and columns | The compatibility layer can hide joins, allow-lists, table mapping and workspace predicates | Trace `pgClient` payload generation → `query/get/count/write` handlers → SQL table resolver and tests |
| FE-BE-03 | Every domain action has not yet been mapped to its exact handler function and SQL tables | Dispatcher case count alone does not prove internal call graph | Extract case body/called function, query modules, tables, auth checks and tests per action |
| FE-BE-04 | API actions with no direct frontend caller have not been classified | They may be provider callbacks, cron, external API, legacy, or genuinely unused | Search server, Express, webhook, cron, tests, OpenAPI and scripts before any deprecation |
| FE-BE-05 | Feature access and authorization are not the same | Navigation visibility is not a server-side permission boundary | Complete per-action role, workspace, record and related-record authorization review |
| FE-BE-06 | Route coverage is not E2E coverage | Lazy route, query params, detail state, refresh and browser back/forward may be untested | Build route-to-E2E matrix including auth, empty/error/loading states and RTL/LTR |
| FE-BE-07 | Direct service/API bypasses may create inconsistent error and telemetry behavior | A feature can bypass a common service facade | Inventory direct `fetch` and `callApi` imports; standardize only after evidence and tests |
| FE-BE-08 | Physical table list and relationship graph remain incomplete | Needed before workflow and lifecycle entities are added | Complete migration DDL extraction and replay against disposable PostgreSQL |

## 8. Safe conclusions for the universal-platform design

- Existing CRM routes and services already provide reusable foundations for companies, contacts, opportunities, activities, communication history, campaigns, competitors, evidence, and workflow-adjacent operations.
- The new Idea → Research → Solution → Commercial Proposal → Client Engagement lifecycle should integrate through explicit domain APIs and canonical records, not by adding a parallel frontend-only workflow state.
- The hybrid workflow engine should call domain services/actions for business mutations; it should not treat arbitrary UI routes or generic collection writes as workflow transitions.
- Keep the existing modular-monolith and shared API runtime. The map does not provide evidence for microservices or a new persistence layer.
- Before changing schemas, finish the exact action→handler→SQL→authorization→test mapping and the complete relational inventory.

## 9. Audit limitations

This pass used the current PR branch source at the audit ref above. It verified route registration and screen composition in `src/App.tsx`, direct service imports in the primary route components, named service action literals, the action catalogue and dispatcher case count, and representative generic collection use. It did **not** execute the app, inspect every JSX callback, generate a compiler-level import graph, run SQL tracing, or prove all runtime behavior. “Not observed” must not be translated into “unused.” No runtime code or database schema was changed by this audit.
