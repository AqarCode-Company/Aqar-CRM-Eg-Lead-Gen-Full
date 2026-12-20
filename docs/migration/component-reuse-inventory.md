# Component Reuse Inventory and Package Destination

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** `src/components/{ui,layout,feedback,charts}`, `src/styles/*`, `src/lib/*`, [architecture/frontend-component-reuse-inventory.md](../architecture/frontend-component-reuse-inventory.md) (which records current reuse), `scripts/check-style-layer.mjs`.
- **Status:** the existing reuse inventory is not repeated here. This document adds the destination package for each family and the boundary each package must keep.

## Shared component families

| Family | Files | Current responsibility | Destination package | Boundary rule |
|---|---|---|---|---|
| Primitives | `ui/Primitives.tsx` | buttons, cards, inputs, selects, loading/empty/status text | `packages/ui` | presentational only; no data fetching, no domain types |
| Controls and tables | `ui/Controls.tsx` | icon buttons, badges, table shell, shared focus/hover affordances | `packages/ui` | accessible names are required props, not optional |
| Page kit | `ui/Layout.tsx`, `ui/PageHeader.tsx`, `PageHeaderActions`, `PageHeaderBadge` | page/panel/grid/section/notice composition, title, description, back affordance, badges, actions | `packages/ui` | `Layout` re-exports the single `PageHeader`; do not fork it per app |
| Data workspace | `ui/DataWorkspace.tsx` | sorting, filtering, pagination patterns for list screens | `packages/ui` | filter state stays in the owning app; the component holds no query logic |
| Forms | `ui/Form.tsx`, `ui/Choice.tsx`, `ui/MonthField.tsx`, `ui/TimeField.tsx`, `ui/FilePicker.tsx` | validation display, invalid marking, focus of first missing field, date/time/file controls | `packages/ui` | domain validation stays in the app; the form layer reports, it does not decide |
| Navigation controls | `ui/TabNav.tsx`, `ui/Tooltip.tsx`, `ui/useFocusTrap.ts`, `ui/focusRestore.ts` | RTL-aware arrow-key tabs, tooltips, focus trap and focus return | `packages/ui` (+ `packages/navigation` for the shell) | tooltips never carry the only accessible name |
| Feedback | `feedback/ErrorBoundary.tsx`, `SectionBoundary.tsx`, `ViewBoundary.tsx`, `ToastContext.tsx` | route/section isolation and transient feedback | `packages/ui` | durable errors are not replaced by toasts |
| Shell | `layout/AppShell.tsx`, `ShellFrame.tsx`, `CommandPalette.tsx`, `PublicShell.tsx` | authenticated shell, search/command palette, notifications, quick add, locale/theme, assistant widget mount | `packages/navigation` | the shell must not import an app's feature module |
| Charts | `charts/RevenueBreakdownChart.tsx`, `RevenueForecastWidget.tsx` | revenue visualisation over `recharts` | `packages/ui/charts` (or stay in crm-sales if only one app uses them) | a chart that only one app uses does not belong in `ui` |
| Design tokens | `styles/tokens.css`, `primitives.css`, `base.css` + `scripts/check-style-layer.mjs` | colour, spacing, motion, typography, the style-layer guard | `packages/design-tokens` | the style-layer check must keep failing builds that bypass tokens |
| Motion | `lib/motion.ts` | durations, easing, reduced-motion behaviour | `packages/ui` | `MotionConfig reducedMotion="user"` must survive per app |
| Domain-agnostic helpers | `lib/cn.ts`, `formatting.ts`, `phone.ts`, `normalization.ts`, `location.ts`, `urls.ts`, `selectFilter.ts`, `requestSequence.ts`, `validation.ts` | formatting, Arabic-aware search normalisation, request sequencing | `packages/shared-utils` | no React, no app imports |
| i18n | `src/i18n/I18nContext.tsx`, `ar.json`, `en.json` | locale context, `dir` on `documentElement`, 27 top-level key groups | `packages/i18n` | one key namespace per domain, no app-specific keys inside the shared catalog |
| Testing helpers | `src/lib/*.test.ts` patterns, `tests/fixtures/*` | unit and contract test scaffolding | `packages/testing` | no production imports |

## Components that must not be shared

| Component | Why it stays in its app |
|---|---|
| `features/companies/CompanyFormDialog.tsx`, `CompanyTimeline.tsx`, `EmailComposerDialog.tsx` | they carry CRM domain rules and CRM action calls |
| `features/competitors/*` panels | competitor domain rules, competitor evidence provenance |
| `features/websites/QuoteBuilder.tsx`, `ProposalSheet.tsx`, `WebsiteAddonsEditor.tsx` | commercial pricing rules and the website pricing contract |
| `features/social/*` panels | provider-specific publishing state |
| `features/assistant/*` | assistant provider and proposal semantics |
| `features/imports` mapping UI | import mapping is shared logic, but the screen's record types differ per app |

## Duplication risks to watch during extraction

| Risk | Evidence | Rule |
|---|---|---|
| Two `PageHeader`s appearing (one per app) | the page kit is the most used shared family | apps import from `packages/ui` only; a fork is a review blocker |
| Two `api-client`s appearing | `pgClient` is currently imported by 18 services | only `packages/api-client` may call `/api/db` |
| Two i18n providers with diverging keys | `ar.json`/`en.json` already hold all locales | one provider, app-specific keys added to the same catalog with a domain prefix |
| Design tokens copied into app CSS | `check-style-layer.mjs` already enforces the layer | the guard moves to the package and every app runs it |
| Assistant widget re-implemented per app | it is shell-mounted today | it lives in `packages/navigation` and calls the central assistant actions |

## Cross-feature import to resolve before extraction

`ProspectsView` imported `SocialNotice`/`socialErrorText` from the social feature at an earlier audited ref. That is a presentation concern crossing a domain boundary. Check the current import graph before moving either file: if it still holds, the notice belongs in `packages/ui`, not in `growth-operations`.
