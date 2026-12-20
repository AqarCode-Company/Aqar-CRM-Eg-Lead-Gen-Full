# Screen Consolidation Register

- **Inspected ref:** main @ a96f73963d75e648202eb6b6a17c36edf78eb2b1
- **Phase:** 5 — Screen Consolidation Review
- **Status:** Evidence-backed first-pass register. No route, screen, feature, or capability is approved for removal.
- **Purpose:** Record whether current screens should stay distinct or be considered for a presentation-level relationship, and state the evidence needed before changing callers or URLs.

## Decision labels

- **Keep:** distinct user objective or canonical domain needs its own stable route/screen.
- **Keep separate entry points, shared implementation:** current routes differ in purpose or context while reusing a component.
- **Candidate for contextual presentation:** a section, tab, drawer, or modal may improve a focused task; no route removal is implied.
- **Needs evidence / product decision:** code and documentation do not settle the decision.
- **Deprecate:** only after verified replacements, callers, links, permissions, data and migration/rollback implications. No current row reaches this state.

## Register

| Current route / surface | Current evidence | Decision | Reason | Evidence required before any change |
|---|---|---|---|---|
| Dashboard / | DashboardView aggregates across domains and serves workspace overview. | Keep | Cross-domain entry point is distinct from record maintenance. | Trace widgets, destination routes, permission and empty/error states before changing cards. |
| Prospects /prospects | Dedicated ProspectsView; stage changes are present. Prospect uses Company data. | Keep | Qualification work has a distinct goal while the canonical record stays Company. | Trace stage guard, handler, authorization, and explicit handoff to Company or Opportunity. |
| Companies /companies and Company detail /companies/:id | Company directory and URL-backed detail use separate views. | Keep route and detail distinct; candidate for contextual related-record sections | Detail supports a durable entity context; related records keep their own ownership. | Trace inbound links, return/filter state, missing/forbidden states, and related-record actions. |
| Contacts /contacts | Dedicated route for people in the Company relationship model. | Keep | Contact management is a separate CRM task and record responsibility. | Verify Company context navigation and each parent/child authorization check. |
| Opportunities /opportunities | Dedicated pipeline workspace; board/table presentation exists. | Keep | Opportunity is commercial pipeline data, not Idea or generic workflow state. | Verify transition guards, concurrency, permissions, and audit before changing pipeline interactions. |
| Activities /activities and Follow-ups /follow-ups | Two URLs select modes in the same ActivitiesView component. | Keep separate entry points, shared implementation | Current shared component already reuses implementation; route modes express different work and direct access. | Check external links, notifications, history, tests, and filters before merging or redirecting either URL. |
| Imports /imports | Dedicated import pipeline surface with batch and row history. | Keep | Import is a multi-step operational workflow with its own errors and recovery. | Verify step persistence, supported entities, undo limits, and resume behavior before splitting into a wizard or route set. |
| Competitors /competitors workspaces | One route hosts directory, overview, import, compare, intelligence, insights, and settings; detail is /competitors/:id. | Keep one route and detail; candidate for same-domain tabs/segments | Workspaces share competitor/market context, but current internal selection is not URL-backed. | Trace subview links, history/reload, permissions, evidence provenance, and conversion actions before splitting or changing navigation. |
| Assistant route and global AssistantWidget | Dedicated AssistantView plus shell-level widget. | Keep both pending evidence | A durable assistant workspace and cross-route entry may serve different tasks. | Trace route/widget state, user context, proposal review, permission, focus, and context clearing. |
| Campaigns /campaigns | Dedicated campaign and ICP surface. | Keep | Outreach planning and execution are not the universal workflow runtime. | Trace approval, consent, provider execution, delivery failure, and audit before folding into another route. |
| Jobs /jobs | Dedicated operational job controls and state. | Keep | Execution state is distinct from business lifecycle state. | Verify state machine, authorization, idempotency, cancel/retry, and failure recovery. |
| Social /social internal workspaces | SocialView composes account/content/chatbot-related views. | Keep one route pending trace | Related workspace composition exists; provider/action boundaries remain separate. | Verify provider scopes, subview URL/history, publishing state machine, and recovery before splitting or merging. |
| Websites /websites and pricing /websites/pricing | Website landing plus a nested URL-backed pricing state. | Keep parent and nested entry | Pricing has a distinct access path; it is not automatically a client CommercialProposal. | Trace public/admin access, deep link, pricing history, and quote-to-CRM contract. |
| Channels /channels | Dedicated channel feed/sync feature. | Keep | Feed configuration and sync are a distinct operational goal. | Trace token lifecycle, scope, idempotency, and provider failure. |
| Matching /matching | Dedicated work-post and skill-profile matching feature. | Keep pending product decision | Its user audience and relationship to CRM work are not established by route presence. | Confirm intended product audience, source/retention, privacy and workspace authorization. |
| Reports /reports | Dedicated reporting screen; dashboard separately aggregates. | Keep both pending overlap evidence | Summary and analytical workspace can have different depth and goals. | Compare report datasets, drill-down paths, user tasks, freshness and permissions. |
| Settings /settings | Dedicated settings workspace with internal navigation. | Keep | Configuration and credentials have different risk and ownership from daily CRM work. | Inventory setting owners, permissions, redaction, audit and save failure paths. |
| Style /style | Dedicated StyleGuideView currently appears in authenticated navigation. | Needs product decision; keep URL for now | Repository evidence does not establish whether this is a product utility or development reference. | Confirm audience, environment visibility and inbound links before hiding, moving, or deprecating. |
| Quick Add | Shell-level QuickAddDialog creates a Company and can open the result. | Keep bounded modal | Short create flow returns to the initiating context. | Trace duplicate behavior, validation, keyboard/focus, forbidden and error recovery. |
| Notifications and command palette | Shell-level anchored notification panel and keyboard command palette. | Keep as global utilities | Cross-route actions are appropriate outside primary route grouping. | Verify accessible names, keyboard operation, focus return, result destinations, and loading/error/empty states. |
| Public legal and deletion pages | Explicit routes rendered outside the authenticated shell. | Keep public full pages | They must remain accessible without an authenticated CRM session. | Verify localized content and deletion request/confirmation semantics independently. |

## Evidence gates for future consolidation

Before changing a route, screen, or durable entry point, record:

1. Current and external callers, including direct links, browser history, notifications, command palette, and integration links.
2. Canonical domain owner and whether the proposed target keeps related records distinct.
3. UI action → service → server handler → SQL/provider → tests, including server-side authorization and workspace/record checks.
4. Loading, empty, success, validation, forbidden, partial-data, unsaved-change, concurrency, and recovery behavior relevant to the change.
5. Keyboard/focus, touch/narrow-screen, responsive, Arabic RTL and English LTR impact.
6. Compatibility and rollback behavior for URL or persisted-data changes.

## Conclusion

The strongest verified reuse is component reuse between Activities and Follow-ups, and related same-domain workspaces within Competitors and Social. Neither finding proves route redundancy. Current evidence supports preserving all route entry points while completing action, authorization, deep-link, accessibility, and recovery traces. No deprecation or runtime consolidation is approved.

## Evidence

- [Frontend Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md)
- [Frontend Navigation Architecture](frontend-navigation-architecture.md)
- [UI Presentation Decision Matrix](ui-presentation-decision-matrix.md)
- [Frontend Component Reuse Inventory](frontend-component-reuse-inventory.md)
- [Frontend Business Journey Map](frontend-business-journey-map.md)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Domain Ownership Matrix](domain-ownership-matrix.md)
- [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md)
- [Frontend Product Flow Architect skill](../../.agents/skills/frontend-product-flow-architect/SKILL.md)