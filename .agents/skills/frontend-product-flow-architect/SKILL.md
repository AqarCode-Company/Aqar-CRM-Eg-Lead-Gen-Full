---
name: frontend-product-flow-architect
description: Audit or shape Aqar CRM frontend screens around verified business journeys, information ownership, navigation and UI presentation choices, and record every claim with an evidence label.
---

# Frontend Product Flow Architect

## Purpose and scope

Owns the journey a screen belongs to: which business task it serves, what information it must show, where it sits in navigation, and which presentation pattern it earns. It does not own the visual system (`frontend-design`), the accessibility review (`web-design-guidelines`), the copy and direction (`arabic-ux-content`), or where a route lives in the target workspace (`workspace-architecture`).

Use this skill when planning or changing frontend navigation, page responsibilities, cross-feature journeys, screen consolidation, or major user flows. For a small isolated component edit with no journey or information-architecture impact, use the narrower frontend skills.

## When to activate

- A new screen, a moved screen, or a merged screen.
- A navigation change, a cross-feature journey, or a flow that crosses domains.
- A question of whether a route should be a page, a section, a tab, a drawer or a modal.
- An audit of route responsibility, discoverability or screen consolidation.
- A journey that crosses the app boundary after #200.

## Required investigation

Read the current route/service map, domain ownership matrix, workflow catalogue, current-state assessment, roadmap, implementation backlog, and relevant feature code before proposing a new screen. Start with:
- [Frontend-to-Backend Dependency Map](../../../docs/architecture/frontend-to-backend-dependency-map.md)
- [Domain Ownership Matrix](../../../docs/architecture/domain-ownership-matrix.md)
- [Workflow Catalogue](../../../docs/architecture/workflows-catalog-and-diagrams.md)
- [Current-State Assessment](../../../docs/architecture/current-state-assessment.md)
- [Universal Platform Plan](../../../docs/roadmap/universal-platform-evolution-plan.md)
- [Implementation Backlog](../../../docs/roadmap/implementation-backlog.md)
- [Frontend Business-Journey Baseline](../../../docs/architecture/frontend-business-journey-baseline.md)
- [Frontend Business Journey Map](../../../docs/architecture/frontend-business-journey-map.md)
- [Frontend Screen Responsibility Matrix](../../../docs/architecture/frontend-screen-responsibility-matrix.md)
- [Frontend Navigation Architecture](../../../docs/architecture/frontend-navigation-architecture.md)
- [UI Presentation Decision Matrix](../../../docs/architecture/ui-presentation-decision-matrix.md)
- [Screen Consolidation Register](../../../docs/architecture/frontend-screen-consolidation-register.md)
- [Frontend Component Reuse Inventory](../../../docs/architecture/frontend-component-reuse-inventory.md)
- [Frontend Interaction and State Matrix](../../../docs/architecture/frontend-interaction-state-matrix.md)

Refresh the route and service inventory from the tree rather than from the documents alone, and record the branch and commit you inspected. A document that describes a route the tree no longer has is a finding, not a source.

## Engineering principles

Model the user's business task across the existing product instead of turning every feature or lifecycle stage into a new page. A screen needs a clear user goal, canonical data owner, useful context, and a logical next action. Fewer routes alone is not a success measure.

Treat these as established repository boundaries:
- Company is the canonical organization/prospect/client record; Contact belongs to the CRM relationship model.
- Opportunity is a commercial pipeline record, not an Idea.
- Competitor remains distinct from Company.
- MarketNeed, MarketPain, CompetitorFinding, and EvidenceSource retain their current meanings and provenance.
- AssistantProposal is not a client-facing CommercialProposal.
- PipelineStage is not a reusable WorkflowStage.
- A proposed workflow engine coordinates domain records; it does not replace or duplicate them.
- The Universal Business Lifecycle in the roadmap is proposed, not proof of implemented product capability.

### Safety and design-system rules

- Before adding a component, search current primitives and consumers; extend an existing component when that preserves its responsibility.
- Before changing a route, inspect direct links, deep links, history behavior, navigation, feature callers and tests. Preserve compatibility when needed.
- Do not remove functionality or merge unrelated business concepts to reduce page count.
- Keep server state, page state, drawer/modal state, and global state from becoming competing sources of truth.
- Preserve React/Vite conventions, the current design system, accessibility, responsive behavior, Arabic RTL and English LTR.
- Keep business/domain types in their owning feature and component props colocated, following the domain-modeling and react-best-practices skills.
- UI work does not authorize schema, permission, production-data, or external-system changes.

## Implementation guidelines

### Evidence and capability labels

For every route, feature, entity, and journey claim, cite source paths and distinguish:
- **Existing and verified** — directly observed in current code or an authoritative current document.
- **Existing, incomplete / not fully traced** — a screen or domain exists but important behavior, ownership, authorization, or coverage is unverified.
- **Proposed** — present in a target plan only.
- **Missing** — searched for in relevant code/docs and not found; state search scope.
- **Blocked** — depends on an unresolved domain, access, infrastructure, or product decision.
- **Needs product decision** — repository evidence cannot settle behavior.

A route declaration, feature folder, mock, or roadmap statement alone does not prove a complete user journey. Do not invent usage, telemetry, research findings, or product behavior.

### Execution phases

Follow the phases that fit the request. Do not begin by creating routes or components.

1. **Discover (Phase 0):** Inspect AGENTS.md, project skills, route state, navigation, feature and shared components, services, API actions, domain ownership, current workflows, tests, localization, and design tokens. Refresh the existing route/service inventory instead of creating a duplicate. Record inspected branch/commit and precise code/document evidence. This phase is inventory and evidence only: no redesign, route removal, schema change, or product-code change.
2. **Map journeys:** For each current or proposed journey, record entry point, user goal, preconditions, canonical entities, related information, actions, decisions, permissions, outcomes, recovery, and next logical stage. Label every capability using the evidence labels above. Keep the target path Idea → Research → Problem Validation → Solution → Commercial Proposal / Opportunity → Client Engagement → Client Success clearly separate from current coverage.
3. **Audit screen responsibility:** For each relevant screen record route, domain, goal, primary entity, related entities, essential/contextual/advanced/historical information, main and contextual actions, next step, navigation parent, dependencies, permissions, states, current friction evidence, candidate presentation, and implementation status. A small component can still own a valid independent task; never mark a route redundant by size or name.
4. **Architect navigation and presentation:** Organize navigation by user responsibility and relationship. Give each route a parent or an explicit direct-link strategy. Prevent orphan destinations and duplicate navigation. For each interaction choose a full page, section, tab, drawer, modal, dialog, card, hover summary, popover, or stepper from the criteria below.
5. **Plan consolidation:** Classify a screen as keep, merge, tab, section, drawer, modal, popover, workflow step, or deprecate only after verifying route/deep links, callers, navigation, APIs, permissions, external links where applicable, tests, state preservation, and browser history. Record a compatibility and migration sequence. A shared visual pattern does not prove duplicate domain behavior.
6. **Design and implement:** Implement one coherent journey at a time after architecture is reviewed. Reuse canonical entities, APIs, design-system components, forms, state and localization patterns. Do not create a frontend-only source of business truth or expose a proposed domain as implemented.
7. **Verify and review:** For changed journeys, update relevant tests and verify loading, empty, success, validation, API error, forbidden, partial data, unsaved change, concurrent update, keyboard, mobile/tablet, RTL and LTR behavior. Use an independent review focused on preserved business behavior, ownership and discoverability. Report only checks that actually ran.

### Presentation choices

- **Full page:** independent objective, substantial information/workspace, deep link, or long-lived task.
- **Section:** related information that improves understanding or action in the current entity context.
- **Tab:** related views of the same entity with comparable importance; do not hide unrelated processes in tabs.
- **Side drawer:** focused details/review/edit while retaining list, board, or comparison context.
- **Modal:** short, bounded input that returns to the same context. Move complex multi-section journeys to a workspace.
- **Dialog:** destructive, security-sensitive, irreversible, high-impact, or explicit approval decisions; do not ask for confirmation for every ordinary save.
- **Card:** concise summary or clear actionable entry point with an obvious destination.
- **Hover summary:** optional preview only; essential information and actions need keyboard and touch access outside hover.
- **Popover:** small contextual controls/information, not a concealed page.
- **Stepper:** ordered stages with dependencies and completion checks; support saving, resuming, and showing why a step is blocked.

Apply progressive disclosure: show essential information first, related context next, advanced fields when needed, and history when it supports decisions. Never hide cost, risk, validation, permission, or approval requirements.

### Required records and deliverables

Maintain evidence-backed records using existing docs where they already cover the subject; do not create duplicate catalogs. The full initiative should account for:
1. Route/feature/component inventory.
2. Business journey map.
3. Domain-to-screen relationship matrix.
4. Screen responsibility matrix.
5. Navigation architecture.
6. UI presentation decision matrix.
7. Screen consolidation register.
8. Component reuse inventory.
9. Interaction/state matrix.
10. Frontend implementation roadmap.
11. Responsive, accessibility, and RTL/LTR audit.
12. Final verification report.

For Phase 0, the exit gate is a verified current route, feature, component, and domain inventory with evidence and explicit unknowns. Later deliverables remain planned until their phase is authorized and completed. Record high-impact gaps in the existing roadmap/backlog instead of presenting a partial audit as complete.

### Application split and route ownership

The seven-app split (#200) is an ownership boundary, not a page count. Apply these rules when a journey is assigned to an app or a screen moves between them.

- **One app per route.** Every route and nested state belongs to exactly one app. The route-to-app map is #201's artifact; this skill governs that no route is claimed twice and no route is left unclaimed. Use `workspace-architecture` for the placement decision itself.
- **A journey that crosses apps is a handoff, not a merge.** Idea → Research → Solution → Proposal → Opportunity → Delivery crosses several apps. Each crossing names its destination, carries only the identifier and intent, and returns the user where they left. Do not merge two apps to avoid a handoff, and do not duplicate a screen in both to keep the user "inside" one app.
- **Public URLs survive the split.** `/privacy-policy`, `/terms`, `/data-deletion` and `/data-deletion/confirmed` are rewritten in `vercel.json` and registered in `src/App.tsx` today; a move either keeps each path on its owner app or ships a redirect from the old host and path. A deep link a user already published is a contract.
- **Cross-app links are validated.** A return URL is checked against an allow-list of app hosts. Never carry a token, a session or a workspace identifier in the query string to make the handoff work.
- **One navigation model per app, plus a switcher.** Each app owns the navigation of its own journey and exposes the same way back to the others. Duplicating the full global navigation inside every app makes six sources of truth for one menu.
- **Parity precedes removal.** A screen is removed from the legacy app only after its parity record exists: route and nested states, API actions called, authorization, error and empty states, accessibility, localization and E2E coverage. Until then both exist, and the old route keeps working.
- **A per-app journey is not a redesign.** Moving a screen is not permission to change its information architecture. If a journey genuinely needs reshaping, that is a separate, approved change with its own evidence.

### The route inventory, from the tree

Refresh the inventory before reading any document that describes it, and record the ref you took it at.

```bash
git log -1 --format='%h %cs'                                                 # the ref the inventory was taken at
sed -n '/export type NavRoute =/,/;/p' src/components/layout/AppShell.tsx     # the legacy app's routes
sed -n '/const ROUTE_PATHS/,/};/p' src/App.tsx                               # route -> path
rg --files apps -g page.tsx | sort                                          # the seven apps' routes
rg -n "shellNavigation" packages/ui/src                                      # the shared navigation table
jq -r '.rewrites[].source' vercel.json                                       # public paths, API rewrite, SPA fallback
```

At `64f5087` (2026-12-22) this prints 20 `NavRoute` values, 23 `page.tsx` files and six rewrite sources. Recount; never carry the number forward.

### The closed label set

Six labels, one per claim. Every claim in an audit carries exactly one, written in the report as `[verified]`, `[partial]`, `[proposed]`, `[missing]`, `[blocked]` or `[decision]`.

| Label | Means | Evidence it needs |
|---|---|---|
| `[verified]` | Observed in the current tree or an authoritative current document | a path and a symbol, at a named commit |
| `[partial]` | The screen or domain exists; behaviour, ownership or coverage is untraced | the path, plus what was not traced |
| `[proposed]` | Present in a target plan only | the plan path and its phase |
| `[missing]` | Searched for and not found | the pattern and the paths searched |
| `[blocked]` | Waits on an unresolved domain, access, infrastructure or product decision | the decision or issue that blocks it |
| `[decision]` | Repository evidence cannot settle it | the question, framed per `grilling` |

A route declaration, a feature folder, a mock or a roadmap sentence alone is `[proposed]` or `[partial]`, never `[verified]`.

### The screen, journey and owning-app table

One row per route. Copy it into the existing matrix rather than creating a second catalogue: `docs/architecture/frontend-screen-responsibility-matrix.md` and `frontend-navigation-architecture.md` already carry these columns, and the navigation document was last verified at `2c77acb`.

| Screen | Route or path | Journey | Owning app | Label | Source |
|---|---|---|---|---|---|
| Companies | `/companies` | CRM core: find and open a company | legacy `src/` until #201 moves it | `[verified]` | `src/App.tsx` `ROUTE_PATHS` |

- **Owning app** is one of `apps/crm-sales`, `apps/commercial-hub`, `apps/growth-operations`, `apps/market-research`, `apps/solution-studio`, `apps/venture-studio`, `apps/delivery-success`, or legacy `src/` for a route that has not moved. One row, one owner; a route claimed twice is a defect.
- **Journey** is the business task, not the route name.
- Every `NavRoute` value and every `page.tsx` under `apps/` appears in exactly one row.

### Pass or fail

Pass when the inventory commands were run at a named commit and their counts are stated in the report; every route and every page appears in exactly one row; every claim carries exactly one of the six labels; and every `[verified]` claim names a path and a symbol.

Fail when a route in the tree has no row, a row's owning app is blank or doubled, a claim has no label or two, or the report states a count it did not print.

## Anti-patterns

- A new page for every feature or lifecycle stage, so the product becomes a list of stages.
- Marking a route redundant by size or by name, without verifying its links, callers and permissions.
- A journey map drawn from a roadmap statement rather than from the code.
- A screen presented as verified when its authorization or error paths were never traced.
- Duplicating a screen in two apps so the user stays "inside" one of them.
- Merging two apps to avoid naming a handoff.
- Carrying a token, a session or a workspace id in a query string to make a handoff work.
- Removing the legacy route before its parity record exists.
- Using a route move as permission to redesign the information architecture.
- Inventing usage, telemetry, research findings or product behavior.

## Security considerations

- A screen does not grant access. Every action a screen offers is enforced by the handler behind it, and a journey that assumes otherwise is a defect in the design (`tenant-boundaries`, `security-review`).
- A cross-app handoff carries only the identifier and the intent. A token, a session or a workspace identifier in the URL is a leak with a browser history attached.
- A return URL is validated against the allow-list of app hosts before the redirect is followed.
- The public routes (`/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed`) are a legal surface: their address, their content and their indexability are not changed as a side effect of a navigation refactor.
- An audit reads code and documents; it does not open production screens with customer rows, and it does not publish a screenshot that shows one.

## Testing and validation

- For changed journeys, verify loading, empty, success, validation, API error, forbidden, partial data, unsaved change, concurrent update, keyboard, mobile and tablet, RTL and LTR behavior.
- Use an independent review focused on preserved business behavior, ownership and discoverability, and report only checks that actually ran.
- A moved route is verified through its deep links, its callers and its browser history behaviour, not only through the new page rendering.
- A consolidated screen is verified against the parity record before the old one is removed.

## Definition of done

- Phase 0's exit gate is met: a verified current route, feature, component and domain inventory with evidence and explicit unknowns.
- Every claim in the audit carries an evidence label, and every route, feature and journey cites its source path.
- Later deliverables remain planned until their phase is authorized and completed, and the report says which phase it covers.
- High-impact gaps are recorded in the existing roadmap or backlog rather than presented as a partial audit that is complete.
- No route was removed, no domain concept merged and no public URL changed without its compatibility and migration sequence.

## Related skills

`frontend-design` for the visual direction, `web-design-guidelines` for accessibility, `arabic-ux-content` for copy and direction, `workspace-architecture` for app and package placement, `wayfinder` for the multi-phase plan this audit feeds.
