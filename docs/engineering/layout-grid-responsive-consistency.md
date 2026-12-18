# Repository-Wide Layout, Grid, Spacing & Responsive Consistency

> **Continuation source of truth — read this file before every implementation session.**
>
> This is a repository-wide remediation task, not a one-page screenshot patch. If work is interrupted, resume from the first unchecked item below, inspect the current branch and working tree first, and update this document with verified progress. Never mark an item complete based on intention or static assumptions.

## Mission

Make every CRM route and nested screen feel like one cohesive enterprise application by auditing and correcting page spacing, content widths, grid tracks, card anatomy, KPI rows, section rhythm, filters/toolbars, tables, overflow, responsive transitions, and RTL/LTR behavior.

Use the supplied four-card RTL KPI screenshot as a visual reference for comparable statistic groups: equal tracks where appropriate, consistent height/padding/gaps, aligned labels and values, correct RTL order, and graceful responsive collapse. Do not copy screenshot dimensions blindly.

## Mandatory execution protocol

1. Before editing, inspect the latest `main`, this branch, open PRs, recent commits, and the current diff. Preserve concurrent work; never reset, force-push, overwrite, or revert another contributor's changes.
2. Inventory routes from the actual router and map every page component, nested detail view, tab, dialog, drawer, loading/empty/error state, and major responsive variant. The route list below is a starting point, not an exhaustive assumption.
3. Audit the rendered structure and stylesheet rules, not only class names. Record findings with route, component/file, viewport/direction, root cause, severity, and fix.
4. Fix shared root causes in design tokens and shared layout primitives first; then migrate/fix page-specific exceptions only when semantically justified.
5. Validate every changed route at the viewport matrix and in RTL/LTR where supported. Do not claim browser verification without actual browser evidence.
6. Run tests, lint, typecheck, style-layer checks, and production build. Record exact commands and outcomes.
7. Update this checklist after each meaningful batch. On continuation, start at the first unchecked task and re-check current repository state before resuming.

## Route and surface inventory

Initial route mapping was read from `src/App.tsx` (`ROUTE_PATHS`, `readLocation`, and the route render switch). This is a router-level inventory only; nested feature components and conditional states still require file-by-file audit.

- [x] Dashboard (`/`)
- [x] Prospects (`/prospects`)
- [x] Companies (`/companies`) and dynamic company detail (`/companies/:companyId`)
- [x] Contacts (`/contacts`)
- [x] Opportunities (`/opportunities`)
- [x] Activities (`/activities`)
- [x] Follow-ups (`/follow-ups`)
- [x] Imports (`/imports`)
- [x] Competitors (`/competitors`) and dynamic competitor detail (`/competitors/:competitorId`)
- [x] Assistant (`/assistant`)
- [x] Campaigns (`/campaigns`)
- [x] Jobs (`/jobs`)
- [x] Social (`/social`)
- [x] Websites (`/websites`) and pricing (`/websites/pricing`)
- [x] Channels (`/channels`)
- [x] Matching (`/matching`)
- [x] Reports (`/reports`)
- [x] Settings (`/settings`)
- [x] Style Guide (`/style`)
- [x] Public routes: `/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed`

Inspect actual router configuration and add any missing route/surface here. The checked route entries above mean only that the URL mappings were identified, not that their visual audits are complete.

- [ ] Dashboard and KPI/statistics groups
- [ ] Prospects
- [ ] Companies (table, cards/Kanban if present)
- [ ] Company detail and every nested tab/section
- [ ] Contacts
- [ ] Opportunities (table and Kanban)
- [ ] Activities
- [ ] Follow-ups
- [ ] Campaigns
- [ ] Channels
- [ ] Competitors and competitor details
- [ ] Assistant
- [ ] Jobs
- [ ] Social
- [ ] Websites and pricing-related views
- [ ] Matching
- [ ] Reports and charts
- [ ] Imports and every wizard step
- [ ] Settings
- [ ] Style Guide
- [ ] Login and public/legal pages if part of the app
- [ ] Every dialog, drawer, popover, tab panel, empty/loading/error state, and conditional subview discovered

For each surface inspect: page container, content width, header spacing, section order/rhythm, grid definitions, card groups, filters/toolbars, tables/lists, nested content, overflow, responsive behavior, and RTL/LTR.

## Audit requirements

### 1. Page width and alignment
- [ ] Consistent content edges across comparable screens.
- [ ] Appropriate use of available AppShell content width without arbitrary global max-width.
- [ ] Nested views do not accumulate accidental margins/padding.
- [x] Added shared `min-inline-size: 0` safeguards to page-stack children, page-header children, and direct children of `.crm-grid-2` through `.crm-grid-6`.
- [ ] Audit remaining nested flex/grid children and confirm with browser evidence.
- [ ] Long labels, URLs, emails, IDs, and numeric values cannot force page overflow.
- [ ] Sidebar/navigation does not cover or constrain content incorrectly.

### 2. Grid system
- [ ] Audit all uses and definitions of `crm-grid-2` through `crm-grid-6`.
- [x] Shared grid tracks use `minmax(0, 1fr)` and token-based gaps.
- [ ] Verify actual minimum content widths and breakpoint transitions in the browser.
- [ ] Check fixed/min widths and intrinsic sizing for overflow.
- [ ] Check intermediate breakpoints for awkward sparse or cramped layouts.
- [ ] Use semantic column counts; do not force unrelated content into the same grid.
- [ ] KPI four-card groups use four equal columns only when the available width and content support it; collapse progressively on smaller screens.
- [ ] Add/adjust shared primitives only after checking existing Layout.tsx, Primitives.tsx, and CSS contracts.

### 3. Spacing and visual rhythm
- [ ] Standardize page stack, section gap, card padding, card header/body gap, row gap, and label/value gap.
- [ ] Remove accidental double spacing from nested wrappers.
- [ ] Align page headers, section headings, cards, filters, and tables to consistent edges.
- [ ] Avoid arbitrary per-screen spacing values and `!important` patches.
- [ ] Use existing tokens in `src/styles/tokens.css`; add a token only when the design system genuinely lacks a semantic value.

### 4. Cards and KPI/statistic groups
- [ ] Consistent card padding, radius, border, header anatomy, and internal rhythm.
- [x] Migrated comparable KPI groups in Dashboard, Competitor Insights, Competitors Overview, Market Intelligence, and Work Matching to the existing shared `.crm-stat` / label / value foundation.
- [ ] Verify KPI groups visually at phone, tablet, and desktop widths; source-level class consistency is not visual proof.
- [ ] Labels do not clip or collide with values/actions.
- [ ] Numeric values support tabular alignment and long/localized values.
- [ ] No fixed height clips translated or multiline content.
- [ ] Do not force unrelated cards to identical heights.

### 5. Filters, toolbars, tables, and lists
- [x] Reports OpenAPI panel heading now wraps and protects its endpoint label at narrow widths.
- [ ] Filter controls wrap cleanly and remain usable on narrow screens.
- [ ] Search/select/action controls have sensible minimum/maximum sizing.
- [ ] Toolbars do not overlap or push actions outside the viewport.
- [ ] Wide tables scroll inside their own container, not at page level.
- [ ] Horizontal scrolling has usable cues and preserves table semantics.
- [ ] Pagination, empty states, and bulk actions remain aligned and accessible.

### 6. Responsive viewport matrix
Check each route and major nested state at:
- [ ] 320px
- [ ] 360px
- [ ] 375px
- [ ] 390px
- [ ] 430px
- [ ] 768px
- [ ] 820px
- [ ] 1024px
- [ ] 1280px
- [ ] 1440px
- [ ] 1920px

At every applicable size verify no unintended page-level horizontal overflow, clipped content, overlapping controls, broken grid transitions, unreadable text, inaccessible actions, or content hidden behind navigation. Verify usability, not merely absence of a scrollbar.

### 7. RTL/LTR and localization
- [ ] Verify Arabic RTL and English LTR.
- [ ] Prefer logical CSS properties (`margin-inline`, `padding-inline`, `inline-size`, `inset-inline`) over physical left/right assumptions.
- [ ] Check mixed-direction phone numbers, emails, dates, IDs, and numeric values.
- [ ] Check breadcrumbs, icons, directional controls, charts, tables, filters, and card alignment.
- [ ] Test long Arabic translations and multiline labels.
- [ ] Preserve all existing translation and business behavior.

### 8. Shared architecture
Inspect and evolve existing foundations before introducing abstractions:
- `src/styles/tokens.css`
- `src/styles/base.css`
- `src/styles/primitives.css`
- `src/components/ui/Layout.tsx`
- `src/components/ui/Primitives.tsx`
- `src/components/layout/AppShell.tsx`

- [ ] Keep one source of truth for spacing, grids, containers, cards, and toolbars.
- [ ] Avoid a second competing layout system.
- [ ] Keep global AppShell changes out of scope unless evidence identifies it as the root cause.
- [ ] Preserve public component APIs where practical and document intentional exceptions.

### 9. Verification and evidence
- [x] Added `docs/engineering/layout-audit-matrix.md` with route/component mapping, confirmed source-level findings, and explicit pending browser-verification matrix.
- [ ] Browser screenshots captured for representative and problematic routes at required widths.
- [ ] RTL and LTR screenshots/manual notes attached where supported.
- [ ] Console/runtime errors checked.
- [ ] Relevant unit/component tests added or updated.
- [ ] Existing test suite passes.
- [ ] Lint passes.
- [ ] Typecheck passes.
- [ ] Style-layer/token enforcement passes.
- [ ] Production build passes.
- [ ] Final diff reviewed for unrelated changes and regressions.

## Engineering constraints

- Do not patch only the supplied screenshot.
- Do not copy CSS between pages when a shared root cause exists.
- Do not introduce arbitrary pixel values outside the approved token layer.
- Do not use `!important` as a shortcut.
- Do not hide overflow to conceal broken layout.
- Do not change business logic, API contracts, authentication, persistence, or data semantics.
- Do not remove existing functionality or replace real data with mock data.
- Do not redesign the visual identity unnecessarily.
- Do not overwrite concurrent work or discard uncommitted changes.
- Do not close related issues until every acceptance criterion is verified and evidence is attached.

## Progress log

Update this section in every implementation session.

- **Status:** In progress — requirements baseline and first shared grid correction committed; full route-by-route remediation and browser verification remain pending.
- **Last completed step:** Read the route map/render switch in `src/App.tsx`; identified the main authenticated routes, company/competitor detail routes, website pricing route, and public/legal routes. Updated shared `.crm-grid-*` breakpoints so all grids start at one column on narrow phones, grow to two/three columns at tablet widths, and only expand five/six-column layouts at wide desktop widths. This removes the prior forced two-column layout for `.crm-grid-4/5/6` below 40rem and avoids prematurely forcing five/six tracks at 64rem.
- **Next step:** Inventory each route's actual feature component, nested tabs/dialogs, and grid/card usage; build the route-by-route audit matrix; then continue shared fixes and page migrations.
- **Verification status:** No browser screenshots, runtime checks, automated tests, style check, typecheck, lint, or production build have been run in this environment. Do not claim the grid change is visually verified until these are run.
- **Known limitation:** Static GitHub source inspection does not prove rendered behavior. Browser screenshots and viewport validation must be performed in a real browser environment before claiming completion.

## Definition of done

Every application page and nested surface follows a coherent shared layout system; grids and spacing are predictable; KPI groups are consistent; tables and controls remain usable at supported widths; RTL/LTR is correct; existing functionality is preserved; and all verification results are documented with evidence.
