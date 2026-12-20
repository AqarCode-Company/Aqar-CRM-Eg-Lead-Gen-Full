# Frontend Screen Responsibility Matrix

- **Inspected ref:** `main` @ `f2ceb19df9d0a84b8c3b89a92b816724718d13ed`
- **Phase:** 2 — Screen Responsibility Audit
- **Status:** Evidence-backed first pass over current route entry components and app-level composition. It records responsibilities and open traces; it is not a redesign approval.
- **Scope:** Authenticated route screens, nested route states, shared cross-route surfaces, and public legal pages.

## Evidence and limits

The route map and view composition were inspected in `src/App.tsx` and `src/components/layout/AppShell.tsx`; feature entry points were inspected under `src/features/`. The dependency map and business journey map provide additional context. A route/component proves that a surface exists, but does not prove a complete handoff, permission rule, server action, or recovery path. Those remain open unless explicitly called out below.

Labels used here:
- **Verified composition:** current route or shared surface is directly wired in the application.
- **Existing, incomplete:** a feature and some user actions are visible, but an important relationship, transition, authorization rule, or recovery case is not fully traced.
- **Proposed:** a future journey relationship only; it is not implemented capability.

## Authenticated route matrix

| Route / current screen | User responsibility and canonical owner | Related context and next action | Current presentation / navigation evidence | Open evidence before redesign |
|---|---|---|---|---|
| `/` — `DashboardView` | Get a workspace overview. The dashboard aggregates across CRM domains; it is not the owner of those records. | Company, Opportunity, activities, notifications, and configured dashboard data may appear as summaries. Each card’s destination and permission behavior need per-widget tracing. | Full route in the authenticated shell; direct links and Quick Add are shell-level entry points. **Verified composition.** | Trace every widget to its query, action, canonical owner, empty/error state, and target route. |
| `/prospects` — `ProspectsView` | Review prospective organizations and their qualification stage. Prospect records use the existing Company model. | Stage change is visible in the prospect experience. Opening a Company or creating an Opportunity may be a later task, but automatic handoff is not established. | Dedicated route. E2E coverage for opening the view and changing stage is recorded in the journey baseline. **Existing, incomplete.** | Trace stage guards, handler authorization, persistence, and any explicit Company/Opportunity handoff. |
| `/companies` — `CompaniesView` | Find, filter, create, and maintain canonical Company records. | Company detail, Contacts, Opportunities, Activities, communications, and attachments can be related context. Do not infer that every related action is available to every role. | Directory is a full route. Selecting a company can enter the distinct `/companies/:id` state. **Verified composition.** | Trace each detail entry and back/forward path; map actions and related-record tenant checks to handlers/tests. |
| `/companies/:id` — `CompanyDetailView` | Work in the context of one canonical Company. | Related Contact, Opportunity, Activity, communication, and attachment data remain separate domain records. | Company ID is URL-backed and restored from browser history by the app router. **Verified composition.** | Trace missing/deleted/forbidden Company behavior, unsaved state, and each child action’s authorization and recovery. |
| `/contacts` — `ContactsView` | Find and maintain people in the CRM relationship model. | Company is the parent relationship context; communications and activities may concern a Contact. | Dedicated route. **Verified composition.** | Trace navigation to/from Company context and verify workspace-qualified Company/Contact access for each mutation. |
| `/opportunities` — `OpportunitiesView` | Review and advance commercial pipeline work. | Opportunity and PipelineStage are canonical here. This is not the proposed Idea or a reusable WorkflowInstance. | Dedicated route with board/table composition in the existing feature. **Existing, incomplete.** | Record exact transition guards, permission checks, concurrency behavior, and failure feedback from UI through SQL/tests. |
| `/activities` — `ActivitiesView` (activities mode) | Record or review CRM work against its related records. | Company, Contact, and Opportunity context may be associated with an Activity. | Dedicated URL; uses the same feature component as Follow-ups. **Verified composition.** | Trace which parent contexts are required, how activity completion changes state, and where users return after save. |
| `/follow-ups` — `ActivitiesView` (follow-up mode) | Review and complete or schedule follow-up work. | Follow-up is an Activity concern; do not create a parallel task entity based on this route. | Separate URL selects a mode of the same component. **Verified composition.** | Verify overdue, completed, rescheduled, forbidden, and concurrent-update behavior plus direct-link state restoration. |
| `/imports` — `ImportsView` | Bring external rows into supported CRM records and review import outcomes. | Mapping, batches, row errors, and undo/history belong to the existing import pipeline; entity types must remain explicit. | Dedicated route with import workflow inside it. **Existing, incomplete.** | Trace supported entity types, destructive undo limits, duplicate resolution, and row-level failure/retry behavior. |
| `/competitors` — competitor directory and workspaces | Maintain competitor identities and work with market-intelligence evidence. Competitor is distinct from Company. | Directory, overview, import, compare, intelligence, insights, and settings are subviews. EvidenceSource, MarketNeed, MarketPain, pricing observations, and findings retain separate meanings. | One route with an in-memory segmented view state; competitor detail has a URL-backed `/competitors/:id` state. **Verified composition.** | Trace subview deep links/history, permissions per action, evidence provenance, and whether an explicit finding-to-Opportunity conversion exists end-to-end. |
| `/competitors/:id` — `CompetitorDetailView` | Inspect one competitor in its market context. | Services, presence, claims, pricing, reviews, findings, and Company links are related records, not one flattened entity. | ID is URL-backed; route remains in the Competitors navigation area. **Verified composition.** | Trace missing/forbidden detail states, child-record permissions, and return behavior to the originating competitor workspace. |
| `/assistant` — `AssistantView` | Configure or use assistant capabilities and review assistant proposals. | AssistantProposal is a proposed internal mutation; it is not a client-facing CommercialProposal. | Dedicated assistant route; a separate AssistantWidget is mounted across authenticated routes. **Verified composition.** | Trace provider-setting permissions, proposal review/apply boundaries, unsaved state, and widget-to-route continuity. |
| `/campaigns` — `CampaignsView` | Configure and review outreach campaigns and ICP inputs. | Campaign and ICP data connect to CRM and communications, but a campaign is not the universal workflow engine. | Dedicated route. **Existing, incomplete.** | Trace campaign approval, execution handoff, consent/opt-out, delivery failures, and audit history through provider integrations. |
| `/jobs` — `JobsView` | Configure, start, inspect, or stop supported background jobs. | Job status is feature execution state; it does not define the status of a Company, Opportunity, or workflow stage. | Dedicated route with job controls in the feature. **Existing, incomplete.** | Verify actual state machine, authorization, idempotency, retry/cancel semantics, provider limits, and failure recovery. |
| `/social` — `SocialView` | Work with social account and publishing-related tasks. | Accounts, calendar/content, chatbot, and replies may share a workspace view while retaining their own service boundaries. | One route composes segmented/lazy-loaded subviews. **Verified composition.** | Trace exact subview state, deep-link behavior, provider scopes, approval, publishing state machine, and recovery. |
| `/websites` — `WebsitesLanding` | Work with website/quote-building capability. | Website pricing is a related configuration surface and may have a distinct access path; lifecycle integration is not inferred. | Dedicated route landing composition. **Verified composition.** | Clarify the user’s goal and entity ownership across quote, website, pricing, and add-ons before rearranging this surface. |
| `/websites/pricing` — `WebsitePricing` | Manage or inspect website pricing according to authorization. | Pricing configuration is separate from CRM Opportunity and from a client-facing CommercialProposal unless an explicit contract is proven. | Nested URL-backed state under `/websites`. **Verified composition.** | Trace role/access checks, public vs admin data, history/restore, and direct-link behavior. |
| `/channels` — `ChannelSyncView` | Manage channel feeds and synchronization. | Feed configuration and sync state relate to content distribution; they are not a general workflow definition. | Dedicated route. **Existing, incomplete.** | Trace token/secret lifecycle, rotation, synchronization idempotency, provider errors, and who can add/remove/rotate feeds. |
| `/matching` — `WorkMatchView` | Save and evaluate pasted/imported work posts against a skill profile. | WorkPost and SkillProfile semantics are feature-owned and do not imply an external job feed. | Dedicated route. **Existing, incomplete.** | Trace scoring inputs, privacy/retention, validation, editing, and workspace authorization. |
| `/reports` — `ReportsView` | Inspect current operational/reporting data. | Report facts should retain their source-domain semantics and authorization. | Dedicated route. **Existing, incomplete.** | Identify every report query, freshness/aggregation rules, role visibility, export behavior, and evidence behind each metric. |
| `/settings` — `SettingsView` | Configure workspace and available integrations/settings. | Workspace settings, credentials, tokens, and feature-specific configuration have different sensitivity and owners. | Dedicated route with internal settings navigation. **Existing, incomplete.** | Trace setting ownership, secret redaction, permission level, audit, and save/error states for each section. |
| `/style` — `StyleGuideView` | Inspect design-system examples and component states; this is not a business lifecycle destination. | Shared UI primitives and interaction patterns are the relevant owners. | Dedicated route. **Verified composition.** | Decide whether this is development-only, authenticated product navigation, or a maintained design reference; no removal is implied. |

## Shared and public surfaces

| Surface | Responsibility | Composition and boundary | Open evidence |
|---|---|---|---|
| Quick Add | Start a bounded Company creation flow from the app shell and optionally open the created Company. | Global dialog wired in `src/App.tsx`; its result updates the active CRM context. **Verified composition.** | Trace keyboard/focus behavior, validation, duplicate handling, permission failure, and route restoration on completion. |
| Assistant widget | Provide assistant access while the user remains on the current route. | Shell-level widget mounted independently of `/assistant`. **Verified composition.** | Trace context passed from the current screen, persistence/continuity, and focus behavior when opening/closing. |
| `/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed` | Serve public legal, consent, and deletion-related information without requiring an authenticated workspace. | Explicit public pages in `src/App.tsx`, outside the authenticated shell. **Verified composition.** | Verify localized content, external reviewer access, deletion request authorization, and confirmation semantics separately from CRM routes. |

## Audit conclusions

1. Route count is not the screen count: Activities/Follow-ups share a component, Competitors and Social contain multiple internal workspaces, and Quick Add/Assistant Widget cross route boundaries.
2. Entity ownership stays in feature/domain services. A screen that shows related records does not become their canonical owner.
3. Current route wiring is not a navigation recommendation. The next navigation pass needs direct-link, browser history, entry/exit, permissions, and recovery evidence.
4. **No feature consolidation or route removal is approved by this matrix.** Any future change needs the relevant source-to-action trace, accessibility/mobile/RTL/LTR review, and compatibility tests.

## Evidence sources

- [App route state and view composition](../../src/App.tsx)
- [Navigation shell](../../src/components/layout/AppShell.tsx)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Frontend Business-Journey Baseline](frontend-business-journey-baseline.md)
- [Frontend Business Journey Map](frontend-business-journey-map.md)
- [Domain Ownership Matrix](domain-ownership-matrix.md)
- [API Action Catalogue and Authorization Boundaries](api-action-catalogue-and-authorization.md)
- [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md)
