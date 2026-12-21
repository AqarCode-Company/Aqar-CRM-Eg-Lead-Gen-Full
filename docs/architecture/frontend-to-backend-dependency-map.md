# Frontend-to-Backend Dependency Map and Migration Feature Inventory

**Audit ref:** `origin/main` at `2c77acb`; route/service claims below were rechecked against source for Issue #201 on 2026-12-20.

**Scope:** React route registration and screen composition, frontend service modules, DB action catalogue/dispatcher, persistence adapter, and non-DB HTTP calls.

**Status:** Migration feature inventory and first-party caller map. Action-handler internals and provider paths remain separately owned by the API/security catalogs linked below.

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

The route map is explicitly declared in `src/App.tsx` as `ROUTE_PATHS`. It contains 20 authenticated navigation routes. The same component conditionally renders each screen; company detail, competitor detail, and website pricing are URL-backed nested states. Competitor and Social subviews are local segmented state, not routes.

| Route key | URL | Screen / route behavior | Main frontend dependency |
|---|---|---|---|
| dashboard | `/` | `DashboardView` | `crmService` |
| prospects | `/prospects` | `ProspectsView` | `prospectService` |
| companies | `/companies` | `CompaniesView`; `/companies/:id` renders `CompanyDetailView` | `crmService`, `commsService` where timeline/comms is mounted |
| contacts | `/contacts` | `ContactsView` | `crmService` |
| opportunities | `/opportunities` | `OpportunitiesView` | `crmService` |
| activities | `/activities` | `ActivitiesView` in activities mode | `crmService` |
| follow-ups | `/follow-ups` | Same `ActivitiesView`, follow-ups mode | `crmService` |
| ideas | `/ideas` | `IdeasView`; create/edit, lifecycle transitions, conversion | `ideaService` |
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

### Forms and nested workflows observed in source

| Route/surface | Major view, dialog, panel, or workflow | Data/side-effect contract |
|---|---|---|
| Company directory/detail and shell Quick Add | `CompaniesView`, `CompanyDetailView`, `CompanyFormDialog`, `CompanyTimeline`, `EmailComposerDialog`, `QuickAddDialog` | Company/related CRM writes; communications timeline/email actions; Quick Add creates a Company and can open the resulting detail route |
| Contacts and Opportunities | `ContactsView`, `OpportunitiesView`, `OpportunitiesTable`, `KanbanBoard` | CRM contact forms/relations and Opportunity board/table updates, including pipeline-stage operations |
| Activities and follow-ups | `ActivitiesView` with two route modes | Activity create/update/complete/schedule; reminder counts are rendered by the shell |
| Imports | `ImportsView` and `importService` | File/sheet input, mapping, validation, batch/row outcomes, and supported-entity writes; supported undo/retry behavior must remain explicit |
| Competitors | Directory/detail/overview/import/compare/intelligence/insights/settings views; `ConvertFindingDialog`, `WebsiteBuilderField` | Competitor edits/import, evidence and finding review, comparison, CRM-company link and explicit conversion actions |
| Ideas | `IdeasView` | Idea create/edit, priority/status validation, lifecycle transition, and conversion through the Idea API |
| Assistant | `AssistantView`, `AssistantWidget`, `ProviderCard`, `SkillsPanel` | Provider setup/probe, assistant chat, proposal review/apply, skill management/evaluation and API-token administration |
| Campaigns | `CampaignsView` | ICP/campaign edits and approval, with company-signal/offer inputs |
| Social | Seven `SocialView` tabs: `AccountsPanel`, `CalendarPanel`, `ApprovalPanel`, `InboxPanel`, `TemplatesPanel`, `ChatbotsPanel`, `ReportPanel`; `PostEditor`, `SocialNotice` | OAuth/account setup, calendar/content, generation, approve/reject/schedule/publish, reply draft/send, templates, chatbot operations and reports |
| Websites and pricing | `WebsitesLanding`, `WebsitesView`, `QuoteBuilder`, `ProposalSheet`, `PromptExamples`, `WebsitePricing`, `WebsiteAddonsEditor` | Kit/quote inputs read public pricing; plan/add-on admin forms save version history through privileged actions |
| Channels, jobs, matching, reports, settings | `ChannelSyncView`, `JobsView`, `WorkMatchView`, `ReportsView`, `SettingsView` | Feed add/remove/rotate/sync, job create/step/stop, matching profile/posts, report reads, workspace/reference settings |
| Public and auth | `LoginScreen`, `AuthNotConfigured`, Privacy Policy, Terms, Data Deletion and confirmation pages | Login/session bootstrap; legal pages load outside `AuthProvider`; data deletion includes an external callback contract |

### Complete runtime component file inventory

The route/workflow table above names the user tasks. This appendix records the runtime TSX component source files under `src/features`, `src/components`, and `src/legal` found on the baseline; `*.test.tsx` files are tests and are not runtime components.

| Source area | Runtime component files |
|---|---|
| `src/` entry and shared providers | `App.tsx`, `main.tsx`, `firebase/AuthProvider.tsx`, `i18n/I18nContext.tsx` |
| `src/features/activities` | `ActivitiesView.tsx` |
| `src/features/assistant` | `AssistantView.tsx`, `AssistantWidget.tsx`, `ProviderCard.tsx`, `SkillsPanel.tsx` |
| `src/features/auth` | `AuthNotConfigured.tsx`, `LoginScreen.tsx` |
| `src/features/campaigns` | `CampaignsView.tsx` |
| `src/features/channels` | `ChannelSyncView.tsx` |
| `src/features/companies` | `CompaniesView.tsx`, `CompanyDetailView.tsx`, `CompanyFormDialog.tsx`, `CompanyTimeline.tsx`, `EmailComposerDialog.tsx` |
| `src/features/competitors` | `CompetitorCompareView.tsx`, `CompetitorDetailView.tsx`, `CompetitorImportView.tsx`, `CompetitorInsightsView.tsx`, `CompetitorSettingsView.tsx`, `CompetitorsOverviewView.tsx`, `CompetitorsView.tsx`, `ConvertFindingDialog.tsx`, `MarketIntelligenceView.tsx`, `WebsiteBuilderField.tsx` |
| `src/features/contacts`, `dashboard`, `ideas`, `imports`, `jobs`, `matching` | `ContactsView.tsx`, `DashboardView.tsx`, `IdeasView.tsx`, `ImportsView.tsx`, `JobsView.tsx`, `WorkMatchView.tsx` |
| `src/features/opportunities`, `prospects`, `quick-add`, `reports`, `settings`, `style` | `KanbanBoard.tsx`, `OpportunitiesTable.tsx`, `OpportunitiesView.tsx`, `ProspectsView.tsx`, `QuickAddDialog.tsx`, `ReportsView.tsx`, `SettingsView.tsx`, `StyleGuideView.tsx` |
| `src/features/social` | `AccountsPanel.tsx`, `ApprovalPanel.tsx`, `CalendarPanel.tsx`, `ChatbotsPanel.tsx`, `InboxPanel.tsx`, `PostEditor.tsx`, `ReportPanel.tsx`, `SocialNotice.tsx`, `SocialView.tsx`, `TemplatesPanel.tsx` |
| `src/features/websites` | `PromptExamples.tsx`, `ProposalSheet.tsx`, `QuoteBuilder.tsx`, `WebsiteAddonsEditor.tsx`, `WebsitePricing.tsx`, `WebsitesLanding.tsx`, `WebsitesView.tsx` |
| `src/legal` | `LegalShell.tsx`, `PrivacyPolicy.tsx`, `Terms.tsx`, `DataDeletion.tsx`, `DataDeletionConfirmed.tsx` |
| `src/components/layout` | `AppShell.tsx`, `CommandPalette.tsx`, `PublicShell.tsx`, `ShellFrame.tsx` |
| `src/components/feedback`, `charts` | `ErrorBoundary.tsx`, `SectionBoundary.tsx`, `ToastContext.tsx`, `ViewBoundary.tsx`, `RevenueBreakdownChart.tsx`, `RevenueForecastWidget.tsx` |
| `src/components/ui` | `Choice.tsx`, `Controls.tsx`, `DataWorkspace.tsx`, `FilePicker.tsx`, `Form.tsx`, `Layout.tsx`, `MonthField.tsx`, `PageHeader.tsx`, `PageHeaderActions.tsx`, `PageHeaderBadge.tsx`, `Primitives.tsx`, `TabNav.tsx`, `TimeField.tsx`, `Tooltip.tsx`, `WebsiteLink.tsx` |

Additional route-level states:
- Unauthenticated users see `LoginScreen` or `AuthNotConfigured`.
- Public legal pages are lazy-loaded: Privacy Policy, Terms, Data Deletion, and Data Deletion Confirmed. They are not members of the 20 authenticated navigation routes.
- `QuickAddDialog` is mounted by the authenticated shell and calls `crmService`; it is a cross-route workflow, not a standalone route.
- `AssistantWidget` is lazy-loaded by the shell as a cross-route assistant surface.
- `App.tsx` bootstraps workspace and reference data via `seedService.ensureWorkspaceAndSeed` and `crmService.fetchReferenceData` before route data is rendered.

Current public paths are `/privacy-policy`, `/terms`, `/data-deletion`, and `/data-deletion/confirmed`. Auth has no separate route path: the current pathname is rendered through `LoginScreen` when no user session is present. Unknown authenticated paths currently resolve to the dashboard in the client route parser; migration acceptance must record this behavior before choosing whether to preserve or replace it with a 404.

## 3. Route → service → action / persistence map

This table records directly observed imports and service calls. “Generic CRUD” means the service uses the Firestore-compatible adapter; its actual DB action is one of the generic dispatcher operations, rather than a domain-specific action name.

| Feature / route | Service modules | Named DB actions observed | Generic collections / persistence boundary |
|---|---|---|---|
| Dashboard | `crmService` | `dashboard` | CRM aggregate reads and workspace reference data |
| Companies + company detail | `crmService`, `commsService` | `companies-page`, `global-search`, `comms-timeline`, `comms-log` where invoked; company CSV/XLSX export | Companies, contacts, opportunities, activities, attachments, audit logs; further reference collections are loaded through CRM service |
| Contacts | `crmService` | `contacts-page` | Contacts and linked company context |
| Opportunities | `crmService` | `board` | Opportunities, companies, pipeline stages |
| Activities / follow-ups | `crmService` | Generic CRUD | Activities and company/contact relationships |
| Ideas | `ideaService` | `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` | `crm.ideas`; references workspace-scoped sectors and companies and can convert an Idea to a workspace Opportunity |
| Imports | `importService` | Generic CRUD; public Sheets fetch is separate | `.xlsx`, `.xls`, and `.csv` uploads; row-error download, Google Sheet fetch, mapping templates, batches and rows; Companies, Contacts, and supported competitor-import data |
| Competitor directory/detail/insights/compare | `competitorService`, plus `crmService` for linked company lookup | `competitor-overview`, `competitor-compare`, `market-insights`, plus generic CRUD | Competitors and linked CRM companies; competitor sub-entities are used by import and intelligence flows |
| Competitor import | `competitorImportService`, `importService` | Generic CRUD | importBatches, importRows, competitors, competitorServices, competitorPricingObservations, evidenceSources, competitorEvidenceLinks, mappingTemplates |
| Prospects | `prospectService` | `prospects-overview`, `prospects-list`, `prospect-stage` | Server-side prospect queries operate over CRM company data |
| Assistant | `assistantService`, `proposalApplyService` | `assistant-models`, `assistant-settings`, provider actions, `assistant-chat`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply`, skills/evaluation actions, API-token actions | Assistant settings/providers/proposals/skills/evaluations and API tokens; company updates are applied through the server proposal-apply transaction |
| Campaigns | `campaignService` | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaign-approve`, `offer-sources` | ICP profiles, campaigns, offers and company signals |
| Jobs | `jobsService` | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | Job records and job-specific target/result data |
| Social | `socialService`, `chatbotService`, `templateService`, `campaignService` | Social account/calendar/post/reply/report actions; chatbot actions; `templates-list`, `templates-sync`; campaign signals | Social accounts, calendars, posts, replies, metrics, ads/reporting; chatbot accounts/bots/answers/conversations/messages; message templates |
| Websites pricing/add-ons | Direct `pgClient.callApi` from `WebsitePricing` and `WebsiteAddonsEditor` | `website-pricing-access`, `website-pricing-history`, `website-pricing-save`, `website-pricing-admin`, `website-addons-admin`, `website-addons-save`, `website-addons-history` | Website pricing and add-on configuration/history |
| Channels | `channelService` | `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` | Channel feed configuration and sync state |
| Work matching | `workMatchingService` | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | Work posts and matching profile |
| Reports | `crmService` | Generic audit-log query; OpenAPI link | Audit logs and API contract endpoint |
| Settings | `crmService`, `seedService` | Generic CRUD and workspace bootstrap | Workspace plus sectors, countries, regions, pipelineStages, sources, tags |
| Quick Add | `crmService` | Generic CRUD / company write plan | Company and related CRM records |
| Website landing / Style guide | None observed in route component | None observed | Local content / UI primitives |

**Important precision note:** The “collections” column is not a complete physical SQL table list. Some services call domain actions that issue SQL directly; others use a helper whose collection name is passed dynamically. The authoritative physical table/column/foreign-key map remains the migration inventory plus the server SQL. Do not infer a table is unused from the absence of a literal collection name in a screen.

## 4. API action surface and client coverage

At this audit ref:
- `api/_lib/dbActions.ts` is the action-name contract input; `api/_lib/db.ts` is the implementation source of truth, with parity guarded by `api/_lib/dbActions.test.ts`.
- Do not carry forward the older 124-action count from this document's previous audit baseline.
- The action list is also the contract input used by the OpenAPI generation/verification workflow.
- Frontend calls are a subset: many actions are invoked by feature services; some actions are intentionally server-to-server, webhook, cron, provider callback, or external API operations and therefore do not have a React caller.
- The generic adapter also uses `query`, `get`, `count`, and `write`; these are not business-domain routes and must be traced by collection + operation + authorization rule.

### Named action groups visible from the frontend

| Domain | Action identifiers |
|---|---|
| CRM / workspace | `dashboard`, `companies-page`, `contacts-page`, `board`, `global-search`, `notifications` (verify active caller before marking) |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-capability-coverage`, `competitor-compare`, `market-insights` |
| Prospects | `prospects-overview`, `prospects-list`, `prospect-stage` |
| Ideas | `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` |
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

The current workflow engine actions are present in `DB_ACTIONS` but have no React feature/service caller or workflow designer route. Treat them as backend-only shared orchestration until a domain-owned user journey is approved; do not invent a screen or assign their records to an unrelated current feature.

### Import/export, locale, and global UI contracts

- `CompaniesView` exports CSV and XLSX; `ImportsView` accepts XLSX/XLS/CSV, fetches Google Sheets through the server endpoint, and exposes row-error downloads. Preserve file validation, parsing and result semantics.
- `I18nContext` provides Arabic/English messages, stores locale client-side, and sets document `lang`/`dir` (`ar`→RTL, `en`→LTR). All current route screens and shared controls consume it; retain mixed-direction ID, email, URL, and numeric rendering.
- `AppShell` owns the visible navigation/command-palette/reminder panel mechanics. Reminder data comes from CRM follow-up/activity semantics. `QuickAddDialog` is a global entry point to the Company create flow. The `AssistantWidget` is mounted across authenticated routes.
- Existing UI primitives, layout, chart, feedback/error-boundary and form components are enumerated in the runtime component file inventory above. Reuse them through a shared Platform design-system boundary; route screen code remains with its business owner.

### Duplicate, shared, and unproven-orphan review

| Candidate overlap | Source evidence | Inventory conclusion |
|---|---|---|
| Prospects vs Companies | Prospect actions operate on `crm.companies`; both routes render different tasks over the canonical Company record | Shared entity, distinct prospect-qualification and account-directory experiences. Do not create a second Prospect company table or merge routes based on storage reuse. |
| Company create vs Quick Add | `CompanyFormDialog` and `QuickAddDialog` share CRM create/write plans; Quick Add can open the created Company | Same domain operation with different entry points. Preserve one Company contract and both entry contexts unless a tested replacement is approved. |
| Generic Imports vs Competitor Import | `CompetitorImportView` composes `competitorImportService` and `importService`; both use batch/mapping infrastructure | Shared import plumbing, separate destination data and workflow. No duplicate import aggregate is implied. |
| Campaigns vs Social | Social may display campaign signals and shares some campaign-service calls, while account/content/post/reply records use social handlers | Integration dependency, not one combined domain. Keep campaign approval and social publishing state distinct. |
| Website quote vs pricing editor | `QuoteBuilder` reads public pricing; `WebsitePricing` and `WebsiteAddonsEditor` use admin/history actions | Read/calculation vs configuration/history tasks. No persisted CommercialProposal or customer quote linkage is proven. |
| Dashboard vs Reports | Dashboard aggregates CRM summaries; Reports reads report/audit data and links to OpenAPI | Potentially overlapping presentation, but no evidence that their source, audience, or purpose is identical. Preserve both in inventory. |
| Assistant widget vs Assistant route | Widget is mounted in the shell; route provides settings/chat/proposals/skills/evaluation | Cross-route entry point vs full work surface; not duplicate implementations by existence alone. |

The source scan found no business feature directory omitted from the route/platform inventory. That is not proof of zero externally linked or unused components: no route-frequency telemetry was available, and server-only jobs, callbacks, API actions and generated links must be checked before deprecation.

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
