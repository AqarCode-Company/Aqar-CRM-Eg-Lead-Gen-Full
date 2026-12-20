# Frontend Component Reuse Inventory

- **Inspected ref:** main @ 16f457df2a3f7b2daa7e7a513685ed1095c32796
- **Phase:** 6 — Component Reuse Inventory
- **Status:** Evidence-backed first pass over shared UI modules and representative feature entry points. This is not a complete call-site or dependency-graph audit.
- **Purpose:** Help future UI work reuse current primitives while keeping domain ownership and feature responsibilities clear.

## Inventory

| Shared module / component family | Current responsibility | Representative verified use | Reuse guidance and open checks |
|---|---|---|---|
| components/ui/PageHeader.tsx | Shared page title, description, back affordance, badges, and page actions; presentational and route-agnostic. | Layout.tsx re-exports the single PageHeader implementation. Feature entry points including CampaignsView and JobsView use the page header pattern. | Reuse for route-level headings. Pass route-specific text and actions from the feature; do not add data fetching or navigation ownership to the shared header. |
| components/ui/Layout.tsx | Page, panel, grid, section and notice composition using style-layer classes. | Shared page-kit module consumed by feature screens. | Reuse layout primitives and tokens. Keep feature data and form state in the owning feature. |
| components/ui/Primitives.tsx | Buttons, cards, form controls, loading/empty/status patterns and related UI primitives. | ProspectsView imports Button, Card, CardHeader, CardTitle, EmptyState, Input, Select, and StatusText. DashboardView uses CardTitle. | Prefer existing primitives over feature-local lookalikes. Inspect component contract and state support before adding variants. |
| components/ui/Controls.tsx | Shared accessible controls such as icon buttons, badges, and table/control patterns. It centralizes focus and control affordances. | ProspectsView and ContactsView import shared Table; AppShell uses IconButton. | Preserve accessible names and shared focus/hover tokens. Do not replace a domain action’s behavior while changing its control styling. |
| components/ui/DataWorkspace.tsx | Shared sorting, filtering, and pagination patterns for data-heavy views. | ProspectsView imports DataPagination; module composes FilterChip, Select, Button and Tooltip. | Reuse for lists with matching semantics. Verify filter persistence, keyboard behavior, and narrow-screen overflow for each consumer. |
| components/ui/Form.tsx | Form wrapper that reports required-field errors in the document language, marks invalid controls, and focuses the first missing control. | ActivitiesView and other feature forms use the shared form layer. | Use the existing validation behavior where the contract fits. Keep domain validation and API error mapping in the owning feature. |
| components/ui/TabNav.tsx and segmented controls | Peer-view navigation with tab semantics and RTL-aware arrow-key navigation; simpler segmented controls are also present in Primitives. | SettingsView imports TabNav; SocialView uses SegmentedControl. | Choose based on peer-view semantics and existing feature convention. Do not turn unrelated tasks into tabs. Record whether state is URL-backed. |
| components/ui/Tooltip.tsx | Optional supplementary explanation tied to a control. | Controls and DataWorkspace compose Tooltip. | Never place the only accessible name, required instruction, or essential action in hover-only content. Verify placement and keyboard/touch path. |
| components/feedback/* and ToastContext | Route/section error boundaries, toast feedback, and request-result notices. | App.tsx owns global ErrorBoundary and ToastProvider; feature screens can use narrower boundaries/toasts. | Keep global failures and local section failures at the correct boundary. Do not replace durable validation/error state with a transient toast. |
| components/layout/AppShell.tsx | Shared route navigation and cross-route actions: search/command palette, notifications, Quick Add, theme/locale, and Assistant widget. | Mounted around authenticated route content in App.tsx. | Keep shell state for genuinely cross-route actions. Feature-specific view state and domain data remain with the feature. |
| components/ui/useFocusTrap.ts and focusRestore.ts | Keyboard focus management for overlays and compact navigation. | AppShell uses useFocusTrap; focusRestore.ts has a dedicated test. | Reuse for overlays and mobile navigation where the contract fits. Verify focus returns to the invoking control and the trapped region is current. |

## Representative feature composition

The route-entry samples show existing shared composition rather than one uniform page template:

- ProspectsView combines shared primitives, Table, and DataPagination.
- ActivitiesView uses the shared Form layer.
- CampaignsView and JobsView use the shared PageHeader pattern.
- SettingsView uses TabNav for its internal settings navigation.
- SocialView composes lazy feature panels and a segmented view selector.
- App.tsx owns global loading/error/auth boundaries and shell-level Quick Add and Assistant surfaces.

These examples establish that shared UI exists and is used. They do not prove that every view uses every primitive or that all repeated patterns are semantically identical.

## Reuse and ownership findings

1. Reuse the single PageHeader implementation; Layout.tsx intentionally re-exports it for the page kit.
2. Reuse tables, filters, forms, and status feedback when their contracts match. Preserve feature-owned domain data, API payloads, validation rules, and action authorization.
3. Review cross-feature UI imports before moving components. For example, ProspectsView has imported SocialNotice/socialErrorText from the Social feature in the inspected version. This may represent generic presentation or intentionally shared copy; inspect consumers and semantics before relocating it.
4. A file under components/ui is not proof of an active reusable consumer. A prior static TSX import-graph pass found WebsiteLink.tsx without a literal relative import at that audited ref. Recheck the current graph and any indirect resolution before changing or deleting it.
5. Shared primitives have focused regression coverage in PageHeader.test.tsx, primitives.guard.test.ts, tooltipPlacement.test.ts, and focusRestore.test.ts. These tests do not replace per-feature workflow and authorization checks.
6. ACCESSIBILITY.md exists in the repository, but the inspected revision is an unfilled contribution template. Treat it as a documentation gap; do not infer an accessibility conformance claim from its presence.

## Reuse decision checklist

Before extracting, duplicating, or moving a component:

- Compare rendered responsibility, inputs, state lifecycle, action semantics, permission boundaries, loading/error behavior, and localization.
- Search callers and imports; confirm actual reuse and module ownership.
- Keep feature-specific props colocated and types in the feature/component that owns them.
- Check public exports and circular dependency direction.
- Reuse current tokens and shared primitives; run focused component tests and relevant feature tests after UI implementation.
- Verify responsive behavior, keyboard/focus, reduced motion, Arabic RTL, English LTR, mixed-direction data, and screen-reader labels where applicable.

## Next phase

Build the [interaction and state matrix](frontend-interaction-state-matrix.md) across route, drawer/modal, form, data-fetch, and global-action states. For each flow, map state owner, transition/event, user feedback, failure/recovery, and relevant verification. Do not create a second design-system inventory.

## Evidence

- [Shared UI directory](../../src/components/ui/)
- [App composition](../../src/App.tsx)
- [Navigation shell](../../src/components/layout/AppShell.tsx)
- [ProspectsView](../../src/features/prospects/ProspectsView.tsx)
- [ActivitiesView](../../src/features/activities/ActivitiesView.tsx)
- [CampaignsView](../../src/features/campaigns/CampaignsView.tsx)
- [JobsView](../../src/features/jobs/JobsView.tsx)
- [SettingsView](../../src/features/settings/SettingsView.tsx)
- [SocialView](../../src/features/social/SocialView.tsx)
- [Accessibility statement](../../ACCESSIBILITY.md)
- [Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md)
- [UI Presentation Decision Matrix](ui-presentation-decision-matrix.md)
- [Frontend Product Flow Architect skill](../../.agents/skills/frontend-product-flow-architect/SKILL.md)