# Frontend Navigation Architecture

- **Inspected ref:** `main` at `2c77acb` (route count reconciled for Issue #201 on 2026-12-20)
- **Phase:** 3 — Navigation Architecture
- **Status:** Existing navigation is verified. The proposed grouping is a reviewable IA direction, not an approved runtime change.
- **Scope:** Authenticated groups, route entry points, nested URL states, global actions, and public routes.

## Principles

1. Organize around a user task and canonical record context, not folders or roadmap stages.
2. Preserve all existing URLs during future navigation work. This proposal does not authorize route removal, redirects, schema changes, or new permissions.
3. Navigation visibility is presentation only; server authorization remains authoritative.
4. Keep frequent CRM work easy to reach and occasional tools discoverable without presenting them as lifecycle stages.
5. Preserve deep links, browser history, mobile access, keyboard access, Arabic RTL, and English LTR.

## Current navigation — verified

src/components/layout/AppShell.tsx defines three groups; src/App.tsx owns route and URL state.

| Current group | Current routes | Evidence note |
|---|---|---|
| Workspace | Dashboard, Prospects, Companies, Contacts, Opportunities, Follow-ups, Activities | Core CRM work. Activities and Follow-ups use one feature component in separate route modes. |
| Intelligence | Competitors, Ideas, Assistant, Campaigns, Jobs, Social, Websites, Channels, Matching | Mixes market intelligence, idea discovery, AI, outreach, jobs, website work, channel feeds, and work-post matching. Group membership does not prove a shared journey. |
| Data | Imports, Reports, Settings, Style | Mixes data operations, reporting, configuration, and the style guide. |

Search/command palette, notifications, Quick Add, locale/theme controls, and Assistant widget are shell-level surfaces. Public privacy, terms, and deletion pages render outside authenticated navigation.

## Proposed task-led grouping

| Proposed group | Routes | User task | Boundary |
|---|---|---|---|
| CRM & Sales | Dashboard, Prospects, Companies, Contacts, Opportunities, Follow-ups, Activities | Qualify organizations, manage relationships, advance sales work, and record follow-up. | Companies and Opportunities remain separate destinations with contextual links; retain both Activities and Follow-ups URLs. |
| Venture Studio | Ideas | Capture and advance business ideas through the existing lifecycle. | Preserve `/ideas`, its separate Idea aggregate, and explicit Opportunity conversion; research-project handoff is not implemented. |
| Market Intelligence | Competitors | Review competitor and market evidence. | Competitor remains distinct from Company. Keep its internal workspaces within the route until deep-link evidence supports a change. |
| Growth & Channels | Campaigns, Social, Channels, Websites | Manage outreach, social work, feeds, and website/quote work. | Adjacent growth capabilities, not one shared lifecycle. Keep service and domain ownership distinct. |
| Operations & Insight | Imports, Jobs, Matching, Reports | Run data operations and inspect operational or matching results. | Supporting tools; execution status is not business lifecycle status. |
| Workspace | Settings, Assistant | Configure workspace and assistant capabilities. | Assistant widget remains globally reachable. Whether the full Assistant screen belongs here is a product decision. |
| Secondary / development reference | Style | Inspect design-system examples and component states. | Current code exposes /style in authenticated nav. Decide whether it is user-facing or development-only; preserve its URL until then. |

## Entry-point map

| Entry | Current target | Future direction | Status |
|---|---|---|---|
| Main navigation | 20 authenticated routes, including `/ideas` | Consider task groups above after discoverability and mobile-density review. | Existing groups verified; regrouping is proposed. |
| Company detail | /companies/:id | Subordinate to Companies; retain direct URL, browser history, and a clear return to the list. | URL-backed; missing/forbidden and filter restoration need tracing. |
| Competitor detail | /competitors/:id | Subordinate to Competitors; retain direct URL and return context. | URL-backed; source subview is not URL-backed. |
| Website pricing | /websites/pricing | Subordinate to Websites; communicate access level. Do not equate it with a client CommercialProposal. | Nested URL state; access path is distinct. |
| Competitor workspaces | Segmented state under /competitors | Keep within the same-domain workspace for now. | In-memory state in App.tsx; deep-link/history coverage incomplete. |
| Social workspaces | Segmented/lazy subviews under /social | Keep together pending action and provider-boundary trace. | Composition verified in SocialView; URL state not verified. |
| Global actions | Search, notifications, Quick Add, Assistant widget | Keep cross-route actions outside route list, with labels, keyboard entry, focus return, and clear destinations. | Shell composition verified; per-flow accessibility/recovery remains open. |
| Public pages | Privacy, Terms, Data Deletion, confirmation | Keep outside authenticated navigation and reachable without login. | Explicit public routes in App.tsx. |

## Requirements before implementation

- **Mobile:** show current location and group hierarchy in compact navigation; no hover-only access; preserve focus on open and close.
- **Keyboard/accessibility:** semantic navigation, visible focus, accessible expanded/current state, predictable Escape and focus return, and labels for icon-only controls.
- **Arabic/English:** reuse translation keys; validate RTL mirroring, icon direction, mixed identifiers, dates, and focus order independently in Arabic RTL and English LTR.
- **Deep links:** retain current URLs, support reload, and give missing/forbidden records a useful return path.
- **Navigation state:** identify current route and nested context. Do not imply in-memory subview selection persists in the URL.
- **Authorization:** menu visibility is presentation only; verify server-side action and record checks.

## Decisions and evidence still needed

1. Decide whether Style is a user-facing utility or development reference.
2. Decide whether Assistant is a primary destination or workspace setting while its widget stays global.
3. Trace direct links, back/forward, and return context for Competitor and Social subviews.
4. Complete route-to-action authorization and error/recovery evidence before changing visibility or routes.
5. Review group names and ordering with Arabic and English labels on desktop and mobile.

## Next phase

After the navigation direction is reviewed, build the UI presentation decision matrix for route, section, tab, drawer, modal, dialog, card, popover, and stepper. Do not implement navigation or screen consolidation until route, action, authorization, accessibility, responsive, RTL/LTR, and regression evidence is available.

## Evidence

- [App route and URL state](../../src/App.tsx)
- [Current navigation shell](../../src/components/layout/AppShell.tsx)
- [Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md)
- [Frontend Business-Journey Baseline](frontend-business-journey-baseline.md)
- [Frontend Business Journey Map](frontend-business-journey-map.md)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md)
