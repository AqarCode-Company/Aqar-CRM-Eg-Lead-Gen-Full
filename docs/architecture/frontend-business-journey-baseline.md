# Frontend Business-Journey Baseline

- **Inspected ref:** main @ 03fa4e342607650b77db1d005291c521e2f31958
- **Assessment date:** 2026-12-20
- **Status:** Phase 0 route/feature/domain baseline refresh. This is an evidence inventory, not a redesign or a claim that every journey is complete.
- **Scope:** Current SPA route ownership and its relationship to existing/proposed business lifecycle stages.

## Purpose and limits

The product direction is business-journey-based: users should work with related information and find the next logical action in context. Phase 0 records the current implementation so later design can be evidence-based. It does not recommend removing or merging routes.

The detailed route-to-service and route behavior inventory remains in [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md). This document adds the current journey/domain reading and explicit limits; it does not duplicate API action tracing.

## Verified route architecture

src/App.tsx owns a small custom URL/state router through ROUTE_PATHS, readLocation(), and locationPath(); this is not a React Router route tree. It declares 19 authenticated navigation keys. src/components/layout/AppShell.tsx groups navigation under Workspace, Intelligence, and Data.

| Route | URL | Current screen / verified behavior | Journey and domain relationship | Status |
|---|---|---|---|---|
| dashboard | / | DashboardView | Workspace overview and entry point into CRM work | Existing route; detailed widget/action tracing remains open |
| prospects | /prospects | ProspectsView | Prospect discovery/CRM surface; do not equate prospect records with proposed Ideas | Existing route; exact lifecycle boundary needs tracing |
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

Authenticated users who are not signed in see LoginScreen/AuthNotConfigured through the app shell; these are auth states, not entries in the 19-route map. Public pages are outside the authenticated route map: /privacy-policy, /terms, /data-deletion, and /data-deletion/confirmed. QuickAddDialog and AssistantWidget are shell-level cross-route surfaces, not routes.

### Component and feature surface

The current feature directories are: activities, assistant, auth, campaigns, channels, companies, competitors, contacts, dashboard, imports, jobs, matching, opportunities, prospects, quick-add, reports, settings, social, style, and websites. Shared UI directories include charts, feedback, layout, and ui. Feature-directory presence is an organization signal; it does not alone prove every sub-capability is complete or independently owned.

Verified cross-route reuse includes ActivitiesView for activities/follow-ups and shared route-level shell surfaces. The competitor route intentionally nests multiple workspaces and detail state. The exact component consumer graph, direct-link usage, and behavior of each panel are not fully traced here.

## Current vs proposed lifecycle crosswalk

| Target lifecycle stage | Current repository evidence | Classification / guardrail |
|---|---|---|
| Idea & discovery | Prospects and CRM Company records exist; no canonical Idea lifecycle is verified in ownership evidence | Proposed Idea must remain distinct from Company/Prospect and Opportunity |
| Market research | Competitors, competitor services/pricing/presence/reviews, evidence sources, findings, market needs and pains exist | Existing research primitives; no ResearchProject lifecycle verified |
| Problem validation | MarketNeeds, MarketPains, evidence links and findings are documented | Existing intelligence concepts; do not create duplicate generic finding/problem data without a semantic gap |
| Solution design | No canonical Solution aggregate verified | Proposed |
| Commercialization | Opportunity is the sales pipeline entity; AssistantProposal is a separate assistant mutation suggestion | CommercialProposal is proposed and must not alias either existing concept |
| Client engagement & success | Company, Contact, Activity, communication, campaign/channel/social capabilities exist | Reuse and trace current ownership first; a dedicated client-success lifecycle is not verified |
| Workflow coordination | Sales pipeline stages and operations/job state exist | No reusable, versioned cross-domain workflow engine verified |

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

This refresh does not complete all repository Phase 0 gates in the implementation backlog. The exact action/handler/authorization/test trace, complete migration/schema inventory, workflow runtime verification, and architecture review remain open. Do not start Idea/Research/Solution screens or consolidate routes until those evidence gates and the product/architecture review are complete.

Subsequent frontend-product-flow records (journey map, domain-to-screen matrix, screen responsibility matrix, navigation architecture, presentation matrix, consolidation register, component reuse inventory, interaction/state matrix, implementation roadmap, UX/accessibility audit, and final verification report) should reuse existing authoritative documents and be created/updated only as their phase is performed.
