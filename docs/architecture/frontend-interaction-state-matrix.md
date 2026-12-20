# Frontend Interaction and State Matrix

- **Inspected ref:** main @ 690fa4a9eb900c7dbc3b7444a1b5ea489203108f
- **Phase:** 7 — Interaction and State Mapping
- **Status:** First-pass evidence map. Shell states and route state ownership are verified where stated; many feature mutation, permission, recovery, and concurrency states remain untraced.
- **Scope:** Authentication/bootstrap, route navigation, lists/details, global shell surfaces, and representative feature workflows.
- **Implementation status:** No runtime or UI behavior is changed by this matrix.

## State model

Keep distinct state owners:
- URL and route selection belong to the app router in src/App.tsx.
- Cross-route surfaces and shell requests belong to AppShell.
- Feature form, list, and view state belong to the feature component.
- Persisted domain and workflow state belong to authenticated server actions and PostgreSQL.
- A toast can acknowledge an outcome, but it is not the source of truth for saved data or a durable validation error.

The exact state-to-service/action/handler trace is required before changing a consequential interaction. UI loading, disabled, or hidden states do not replace server authorization or transactional state guards.

## Shared and shell state matrix

| Flow | State owner | Verified states/transitions | Required states and recovery to trace | Verification evidence |
|---|---|---|---|---|
| Authentication and app bootstrap | AuthProvider and AuthenticatedWorkspace in App.tsx | Auth pending shows a loading state; unauthenticated shows LoginScreen or AuthNotConfigured; authenticated bootstrap sets provisional workspace then loads authoritative workspace/reference data; boot failure is localized. | Retry path, stale auth, reference-data partial failure, cancellation during navigation/unmount, and whether every route has a usable recovery action. | App.tsx composition; feature journey E2E only covers a subset of routes. |
| Route and browser history | App.tsx | Route key, Company ID, Competitor ID, and website pricing state are parsed from URL; popstate restores these URL-backed states. | Unknown path fallback, invalid/deleted/forbidden IDs, preserving list filters/scroll/return context, and reload behavior for internal Competitor/Social subviews. | src/App.tsx; nested route audit in navigation architecture. |
| Global search / command palette | AppShell | Ctrl/Cmd+K opens palette; query under two characters clears results; requests are abortable and sequence-guarded; loading and results are represented; selecting a result can navigate. | Empty vs provider/API error distinction, keyboard result selection, stale query after route change, no-results recovery, and focus return. | AppShell and CommandPalette; request sequence helpers and tests. |
| Notifications | AppShell | Loading, error, empty, and populated states are rendered; item and “view all” actions navigate to Activities. | Retry, notification becoming stale before click, destination context, focus management, and accessible count announcement. | AppShell; request sequence guard is used. |
| Quick Add | App.tsx and QuickAddDialog | Shell opens a Company-creation dialog; successful creation may open Company detail and trigger refresh. | Required-field errors, duplicate, disabled/submitting, API failure, forbidden, save conflict, close with unsaved changes, escape/focus return, and list-state restoration. | App.tsx integration; QuickAddDialog requires its own detailed action trace. |
| Assistant widget and Assistant route | AppShell, AssistantWidget, AssistantView, assistant services | Widget is mounted across authenticated routes and a dedicated route exists. | Context passed from the active route, provider failures, proposal draft/review/apply states, denied actions, retry/idempotency, and clearing sensitive context on close. | Shell/feature composition verified; state and action mapping incomplete. |

## Feature interaction and state matrix

| User task | Current state / entry | State transitions to verify | Failure and recovery that must be visible |
|---|---|---|---|
| Prospect qualification | /prospects list and stage action | Loading → loaded/empty → stage selection → pending → persisted stage or rejected transition. | Validation, forbidden, stale record/concurrent stage update, retry, and explicit Company/Opportunity handoff behavior. |
| Company and Contact work | /companies, /companies/:id, /contacts | List and detail fetch; create/edit; related record navigation; save and refresh. | Missing/forbidden parent, partial related data, cross-workspace child, validation, duplicate, unsaved close, and conflict handling. |
| Opportunity pipeline | /opportunities board/table and stage action | Board/table selection; transition request; conditional server update; refreshed stage. | Invalid transition, lost conditional update, concurrent edit, authorization denial, and stale board refresh. |
| Activities / Follow-ups | /activities and /follow-ups modes | List/filter; create/schedule/complete; refresh between modes. | Due-date validation, already-completed or concurrently modified item, forbidden parent, and route/filter restoration. |
| Import | /imports | Upload/input → mapping → validation → import → row outcomes/history/undo, if the actual feature uses these steps. | File parse failure, partial rows, duplicate conflict, retry, undo constraints, permission failure, and resumability after leaving the view. Exact step sequence is not yet verified by this matrix. |
| Competitor / market intelligence | /competitors route, in-memory workspaces, /competitors/:id | Directory/detail navigation; compare; import; evidence/finding review. | URL reload of selected workspace, partial evidence, source provenance, rejected/approved/converted finding behavior, and permission checks per action. |
| Campaign, Social, Channels, Jobs | Separate feature routes and provider-backed surfaces | Draft/configure → validate/approve → claim/execute → provider result → durable state/history where the code supports it. | Provider timeout with ambiguous outcome, duplicate execution, stale state, revoked credential/scope, manual-vs-scheduled race, retry safety, cancel, and audit visibility. Trace each feature separately; do not assume one shared state machine. |
| Websites and pricing | /websites and /websites/pricing | Load website/quote context; pricing read/edit depending on access path; save/history. | Public vs admin access, forbidden, unsaved changes, stale pricing, validation, and safe restoration. |
| Matching and reports | /matching and /reports | Load profile/posts or report data; submit/edit/recompute; inspect result. | Invalid input, stale or partial result, empty data, visibility scope, privacy/retention and export errors. |
| Settings | /settings internal sections | Load section → edit → validate → save → updated state. | Sensitive values remain redacted, permission-denied changes, provider test failure, rollback of unsaved edits, audit, and concurrent save. |
| Public legal/deletion | Privacy, Terms, Data Deletion, confirmation routes | Public page load and deletion-request/confirmation path where supported. | No-auth reachability, localized content, validation, duplicate request, safe confirmation, and distinction between request and completed deletion. |

## Verification matrix for future UI changes

| State / concern | Questions to answer before a change |
|---|---|
| Loading | Is there a stable loading affordance? Can an obsolete request overwrite a newer view? |
| Empty | Does the page explain what is empty and give a safe next action? |
| Success | Is the persisted result reflected in the owning view, and does navigation preserve context? |
| Validation | Are errors tied to the relevant field, localized, announced, and recoverable without losing input? |
| API/provider error | Is failure distinguished from empty data? Is retry safe and is the previous state preserved? |
| Forbidden / ownership | Does the server decide access? Is a denied action shown without leaking foreign record details? |
| Partial data | Can related records fail independently without hiding usable primary data or inventing completeness? |
| Unsaved state | Can a user recognize unsaved edits and choose a clear recovery path? |
| Concurrent update | Does a conditional transition report stale state and reload the canonical record safely? |
| Keyboard/focus | Can all actions be reached and operated? Does focus move into and return from overlays predictably? |
| Responsive / touch | Does the flow remain usable at narrow widths without hover-only actions or lost context? |
| RTL/LTR | Are layout, icons, mixed IDs, numbers, dates, and currency correct in Arabic and English? |
| Reduced motion | Do state changes respect reduced-motion preferences? |

## Evidence gaps

1. Route-to-service-to-handler-to-SQL/provider and exact test coverage remain incomplete for many screen actions; consult the dependency map and authorization matrices.
2. The workflow catalogue and provider integrations need per-flow state-machine verification, including retry, cancellation, and ambiguous provider outcomes.
3. Direct E2E coverage is narrower than the route list; the baseline records checked journeys and unverified route coverage.
4. ACCESSIBILITY.md is present as an unfilled template at the inspected ref. It is not a conformance report.
5. Do not infer any missing state is absent from code until the specific feature and its tests are inspected.

## Next phase

Use this matrix to build the responsive, accessibility, and RTL/LTR audit with exact route/component evidence and existing test coverage. Then record a scoped frontend implementation roadmap with dependencies, gates, and acceptance evidence. Do not implement a proposed UI state until the owning domain/API transition and failure behavior are understood.

## Evidence

- [App route and bootstrap composition](../../src/App.tsx)
- [Application shell](../../src/components/layout/AppShell.tsx)
- [Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md)
- [Navigation Architecture](frontend-navigation-architecture.md)
- [UI Presentation Decision Matrix](ui-presentation-decision-matrix.md)
- [Screen Consolidation Register](frontend-screen-consolidation-register.md)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Workflow Catalogue](workflows-catalog-and-diagrams.md)
- [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md)
- [Accessibility statement](../../ACCESSIBILITY.md)
- [Product-flow skill](../../.agents/skills/frontend-product-flow-architect/SKILL.md)