# Frontend Business-Journey Baseline

- **Inspected ref:** `main` at `2c77acb` (reconciled for Issue #201 on 2026-12-20)
- **Assessment date:** 2026-12-20
- **Status:** Phase 0 route/feature/domain baseline refresh. This is an evidence inventory, not a redesign or a claim that every journey is complete.
- **Scope:** Current SPA route ownership and its relationship to existing/proposed business lifecycle stages.

## Purpose and limits

The product direction is business-journey-based: users should work with related information and find the next logical action in context. Phase 0 records the current implementation so later design can be evidence-based. It does not recommend removing or merging routes.

The detailed route-to-service and route behavior inventory remains in [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md). Screen goals, ownership, shared surfaces, and open presentation evidence are summarized in [Frontend Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md). The current/proposed stage crosswalk is in [Frontend Business Journey Map](frontend-business-journey-map.md). This document adds the current journey/domain reading and explicit limits; it does not duplicate API action tracing.

## Verified route architecture

`src/App.tsx` owns a small custom URL/state router through `ROUTE_PATHS`, `readLocation()`, and `locationPath()`; this is not a React Router route tree. It declares 20 authenticated navigation keys, including `/ideas`. `src/components/layout/AppShell.tsx` groups navigation under Workspace, Intelligence, and Data.

| Route | URL | Current screen / verified behavior | Journey and domain relationship | Status |
|---|---|---|---|---|
| dashboard | / | DashboardView | Workspace overview and entry point into CRM work | Existing route; detailed widget/action tracing remains open |
| prospects | /prospects | ProspectsView | Prospect discovery/CRM surface; do not equate prospect records with proposed Ideas | Existing route; exact lifecycle boundary needs tracing |
| ideas | /ideas | IdeasView | Canonical `crm.ideas` aggregate with priority/status, lifecycle and explicit conversion actions | Existing route/API; not a Prospect or Opportunity alias |
| companies | /companies, /companies/:id | CompaniesView and CompanyDetailView | Canonical Company organization context; linked contacts, opportunities, activity/comms may be surfaced | Existing route and detail state |
| contacts | /contacts | ContactsView | Contact records in the existing Company relationship model | Existing route |
| opportunities | /opportunities | OpportunitiesView | Existing sales pipeline; not an Idea, solution, or generic workflow instance | Existing route |
| activities | /activities | ActivitiesView in activities mode | CRM activity/timeline work | Existing route |
| follow-ups | /follow-ups | Same ActivitiesView in follow-ups mode | Follow-up work in the same activity feature; already shares screen implementation | Existing route; not a separate feature component |
| imports | /imports | ImportsView | Data import and mapping workflows across CRM records | Existing route |
| competitors | /competitors, /competitors/:id | Directory, overview, import, compare, intelligence, insights, settings, and competitor detail are states under one route | Existing Competitor and market-intelligence/evidence capabilities | Existing route; seven list workspaces share a segmented control |
| assistant | /assistant | AssistantView | Assistant interactions and assistant proposals; proposal is not a client-facing offer | Existing route |
| campaigns | /campaigns | CampaignsView | Campaign/ICP and outreach operations | Existing route |
| jobs | /jobs | JobsView | Extraction/background job operations | Existing route |
| social | /social | SocialView composition | Social planning/publishing, replies, chatbot/templates, and campaigns | Existing route; composed panels, not each a route |
| websites | /websites, /websites/pricing | WebsitesView and WebsitePricing nested URL state | Website delivery/quote and pricing administration | Existing route with a pricing subroute |
| channels | /channels | ChannelSyncView | Channel synchronization | Existing route |
| matching | /matching | WorkMatchView | Work matching | Existing route |
| reports | /reports | ReportsView | Operational/business reporting | Existing route |
| settings | /settings | SettingsView | Workspace and reference configuration | Existing route |
| style | /style | StyleGuideView | Internal design-system reference, not a customer lifecycle stage | Existing route |

Authenticated users who are not signed in see LoginScreen/AuthNotConfigured through the app shell; these are auth states, not entries in the 20-route map. Public pages are outside the authenticated route map: /privacy-policy, /terms, /data-deletion, and /data-deletion/confirmed. QuickAddDialog and AssistantWidget are shell-level cross-route surfaces, not routes.

### Component and feature surface

The current feature directories are: activities, assistant, auth, campaigns, channels, companies, competitors, contacts, dashboard, ideas, imports, jobs, matching, opportunities, prospects, quick-add, reports, settings, social, style, and websites. Shared UI directories include charts, feedback, layout, and ui. Feature-directory presence is an organization signal; it does not alone prove every sub-capability is complete or independently owned.

Verified cross-route reuse includes ActivitiesView for activities/follow-ups and shared route-level shell surfaces. The competitor route intentionally nests multiple workspaces and detail state. The exact component consumer graph, direct-link usage, and behavior of each panel are not fully traced here.

## Current vs proposed lifecycle crosswalk

| Target lifecycle stage | Current repository evidence | Classification / guardrail |
|---|---|---|
| Idea & discovery | `crm.ideas`, `IdeasView`, `ideaService`, and server lifecycle/conversion actions now exist; Prospects remain Company-backed | Existing Idea aggregate remains distinct from Company/Prospect and Opportunity; research-project handoff is not implemented |
| Market research | Competitors, competitor services/pricing/presence/reviews, evidence sources, findings, market needs and pains exist | Existing research primitives; no ResearchProject lifecycle verified |
| Problem validation | MarketNeeds, MarketPains, evidence links and findings are documented | Existing intelligence concepts; do not create duplicate generic finding/problem data without a semantic gap |
| Solution design | No canonical Solution aggregate verified | Proposed |
| Commercialization | Opportunity is the sales pipeline entity; AssistantProposal is a separate assistant mutation suggestion | CommercialProposal is proposed and must not alias either existing concept |
| Client engagement & success | Company, Contact, Activity, communication, campaign/channel/social capabilities exist | Reuse and trace current ownership first; a dedicated client-success lifecycle is not verified |
| Workflow coordination | Sales pipeline stages and operations/job state plus the `0036` versioned workflow API exist on main | Workflow runtime is server-side only; no designer UI or domain subject binding is implemented |

The lifecycle above is a target map from the roadmap, not an implemented sequential workflow. Current routes do not prove a single end-to-end lifecycle or automatic next-stage navigation.

## Phase 0 evidence still needed

1. Trace each route's primary and contextual actions through feature components, service calls, API actions, authorization, persistence and relevant tests.
2. Inventory component reuse by actual imports/consumers, not filenames alone.
3. Verify deep links, direct navigation, breadcrumbs, browser back/forward, query/state preservation and public/auth route boundaries.
4. Record screen-specific loading, empty, error, forbidden, partial-data and responsive/RTL/LTR states from code and tests.
5. Reconcile route/service findings with the existing domain ownership and conflict registers; mark only evidence-backed statuses.
6. Review relevant open and recently merged PR changes at the inspected main ref before treating earlier baselines as current.

No product code, route, domain schema, or runtime behavior was changed as part of this Phase 0 inventory. No usage telemetry was available in the inspected source, so no claim about route frequency or user friction is made.

## Phase boundary and next gate

This refresh does not complete all repository Phase 0 gates in the implementation backlog. Exact action/handler authorization and test traces, full schema parity, research-project and client-scope decisions, and architecture review remain open. Ideas is already implemented; do not expand it into research or solution screens, or consolidate routes, until the remaining ownership and access gates are reviewed.

Subsequent frontend-product-flow records (journey map, domain-to-screen matrix, screen responsibility matrix, navigation architecture, presentation matrix, consolidation register, component reuse inventory, interaction/state matrix, implementation roadmap, UX/accessibility audit, and final verification report) should reuse existing authoritative documents and be created/updated only as their phase is performed.


## Phase 0 verification addendum

- **Current inspected ref:** main @ 5706f500725d5676ac4a59b6501ac350ff0fb22b
- **Code evidence:** The merge since the prior baseline changed skills and documentation only. Route and component observations below were rechecked against current main source.

### Route-to-component and shared UI inventory

| Route / surface | Current component composition observed in source | Evidence and limit |
|---|---|---|
| / and dashboard | DashboardView | Lazy-loaded by src/App.tsx; imports DashboardMetrics and fetchDashboardMetrics from crmService |
| /prospects | ProspectsView | Lazy-loaded; imports prospectService; current E2E journey also opens this route and changes a prospect stage |
| /companies and /companies/:id | CompaniesView, CompanyDetailView, CompanyFormDialog, CompanyTimeline, EmailComposerDialog | Separate list/detail URL state; primary route uses CRM service, detail composition includes related CRM/comms as documented in the dependency map |
| /contacts | ContactsView | Imports listContactsPage from crmService; list selects company context |
| /opportunities | OpportunitiesView, KanbanBoard, OpportunitiesTable, boardGrouping | Imports fetchBoardData and transitionOpportunityStage from crmService |
| /activities and /follow-ups | Same ActivitiesView with a mode prop | One feature component handles both route keys; imports listActivities and follow-up completion/scheduling from crmService |
| /imports | ImportsView and FilePicker | Imports importService; shared import/mapping behavior is also used by competitor import |
| /competitors and /competitors/:id | CompetitorsView, CompetitorsOverviewView, CompetitorDetailView, CompetitorImportView, CompetitorCompareView, CompetitorInsightsView, MarketIntelligenceView, CompetitorSettingsView, ConvertFindingDialog | One route owns seven segmented list workspaces and a detail URL state; competitor domain and evidence ownership remain distinct from CRM Company |
| /assistant | AssistantView, ProviderCard, SkillsPanel; AssistantWidget is shell-mounted | Assistant UI calls assistantService and proposalApplyService; AssistantWidget is cross-route, not a route |
| /campaigns | CampaignsView | Imports campaignService; campaign signals and outreach are not a generic workflow engine |
| /jobs | JobsView | Imports jobsService; job execution status is an operational state |
| /social | SocialView composes AccountsPanel, ApprovalPanel, CalendarPanel, ChatbotsPanel, InboxPanel, PostEditor, ReportPanel, TemplatesPanel and notices | Multiple product capabilities share one route; composition does not prove duplicate domain ownership |
| /websites and /websites/pricing | WebsitesLanding, WebsitesView, QuoteBuilder, ProposalSheet, WebsitePricing, WebsiteAddonsEditor and supporting presets/pricing modules | Pricing has a nested URL state; public quote and authenticated pricing administration have different access paths |
| /channels | ChannelSyncView | Imports channelService |
| /matching | WorkMatchView | Imports workMatchingService |
| /reports | ReportsView | Imports audit log reads from crmService and links to the API contract |
| /settings | SettingsView | Imports crmService and seedService; includes workspace/reference configuration |
| /style | StyleGuideView | UI/design-system reference; no route-level domain service observed |
| Cross-route quick add | QuickAddDialog | Shell-mounts when open and writes through CRM service; no standalone route |
| Auth boundary | LoginScreen and AuthNotConfigured | Shell states for unauthenticated or unconfigured authentication, not entries in ROUTE_PATHS |
| Public legal/data routes | PrivacyPolicy, Terms, DataDeletion, DataDeletionConfirmed under PublicShell | Four public paths outside the authenticated 20-route map |

Shared source component groups include src/components/layout (AppShell, CommandPalette, PublicShell, ShellFrame), src/components/feedback (error/view/section boundaries and toast provider), and src/components/ui (forms, data workspace, page header, controls, primitives, tabs, tooltips, and focus management). Many route screens import PageHeader, PageHeaderActions, Form, DataWorkspace and Primitives. This is a directory and primary-entry inventory, not a complete transitive consumer graph; exact use counts and unused-component claims remain unverified.

### Service and API boundary confirmation

Direct imports in current primary route components confirm the principal service families recorded in the [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md): CRM for dashboard/companies/contacts/opportunities/activities/reports/settings, prospectService, importService, competitorService, assistantService, campaignService, jobsService, channelService, workMatchingService, and composed social services. Website pricing includes direct pgClient API calls. The dependency map contains the initial named-action list and known tracing gaps; this addendum does not claim to re-trace every callback, generic CRUD operation, API handler, authorization check, SQL statement, or server-only action.

### Test and journey coverage evidence

A current recursive Git tree inspection found 115 test/E2E source paths matching the repository's test naming and e2e directory conventions. This is a file inventory, not an execution result or route coverage score.

The checked-in e2e/journey.mjs directly navigates through /, /companies, and /prospects. It therefore provides evidence for one core CRM journey, not for every route, nested detail state, competitor subview, shell surface, browser-history edge, role/forbidden state, or responsive/RTL/LTR combination. tests/a11y-static.test.ts checks source patterns; it should not be described as complete runtime accessibility coverage. Route-specific competitor tests exist under src/features/competitors/__tests__, and website behavior tests exist under src/features/websites. No application tests were run during this documentation-only continuation.

### Phase 0 status after this pass

**Verified now:** the current route registry, the named route-to-primary-view composition, the feature directory names, major nested surface composition, principal service imports in primary route modules, current/proposed lifecycle boundary, and the limited direct E2E route journey described above.

**Still open:** non-TSX and runtime/config-driven component consumers; every control-to-service callback; all route-specific data dependencies and UI states; exact API action-to-handler-to-SQL-to-authorization-to-test links; action-level roles and record permissions; complete deep-link/navigation and back/forward verification; route-specific keyboard/responsive/RTL/LTR behavior; actual usage telemetry; and architecture review of the complete Gate 0 package.

No route is classified for consolidation or removal in this audit. The workflow remains at Phase 0 until the remaining evidence gates in docs/roadmap/implementation-backlog.md are reviewed.


### Static TSX import-graph pass

A static pass over the recursive main tree identified 88 non-test TSX files under src. Following literal relative static imports and literal dynamic imports outward from src/App.tsx reached 86 of those files. src/main.tsx is the application entry point that imports App, so it is outside the App-to-descendants direction. src/components/ui/WebsiteLink.tsx did not appear reachable from App through the inspected literal import graph.

This is an **unreferenced-component candidate**, not proof of dead code: the pass does not cover runtime string-based loading, non-TSX consumers, generated references, external consumers, or all package/tooling entry points. No deletion or consolidation is recommended from this finding. Search actual repo callers and verify exports/package use before any cleanup decision.

The route entry components and the major nested competitors, companies, opportunities, social, websites, assistant, and shared layout/UI components were reachable in the pass. Source graph presence also does not prove a control is visible to a user, reachable under permissions, or covered by an E2E test.
