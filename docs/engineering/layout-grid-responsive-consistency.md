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
- [x] Import the merged PR #100 browser-audit overflow evidence into the layout audit matrix; keep it distinct from new PR #93 verification.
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

- **Status:** In progress — shared grid/KPI source changes and initial route inventory are committed; public/legal/login and selected global overlay sources have now been inspected. Repository-wide rendered verification and remaining route remediation are pending.
- **Last completed step (2026-12-18):** Re-read PR #93, its audit matrix and continuation checklist; compared its branch with current `main`; confirmed PR #100 has merged and identified active overlapping work in #101/#102/#104/#106. Inspected current-main source for legal pages and their shared public shell, login, QuickAddDialog, AssistantWidget, ToastProvider, ViewBoundary and ErrorBoundary. Added the source-inspection checkpoint to the audit matrix without marking any browser checks complete.
- **Next step:** Diagnose and repair the current browser-audit blocker on PR #158 (`main#crm-main` times out in `openRoute` after the public routes); rerun the audit on its exact updated head. Then continue from the first unchecked layout audit item, collecting browser evidence across the required viewport and direction matrix.
- **Verification status:** No new browser screenshots, runtime checks, test run, style check, typecheck, lint, or production build were run in this continuation. Existing browser/viewport matrix remains pending. Do not claim visual verification from source inspection.
- **Integration status (historical entry, 2026-12-18):** At that checkpoint the branch was 22 commits ahead / 58 behind `main`, and PRs #101/#102/#104/#106 were still being tracked. See the dated repository reconciliation below for their current status.
- **Known limitation:** Static GitHub source inspection does not prove rendered behavior. Browser screenshots and viewport validation must be performed in a real browser environment before claiming completion.

## Definition of done

Every application page and nested surface follows a coherent shared layout system; grids and spacing are predictable; KPI groups are consistent; tables and controls remain usable at supported widths; RTL/LTR is correct; existing functionality is preserved; and all verification results are documented with evidence.


## Source inspection checkpoint — 2026-12-18

Inspected current-main source (not a rendered browser session):

- Public/legal composition: `PrivacyPolicy`, `Terms`, `DataDeletion`, `DataDeletionConfirmed`, `LegalShell`, `PublicShell`, and `legalConfig`.
- Login: `LoginScreen`, including the language toggle, email/password form and error state.
- Global surfaces: `QuickAddDialog`, `AssistantWidget`, `ToastProvider`, `ViewBoundary`, and `ErrorBoundary`.
- `AppShell` route integration was inspected, but command palette, notifications and mobile-navigation internals still need dedicated review.
- Candidate only (not confirmed): validate the toast container's `inset-inline-end` + `w-full` sizing at narrow widths before deciding whether a layout correction is needed.

Integration guardrail: PR #100 is merged. The PR #93 branch is 22 commits ahead / 58 behind current `main`; open PRs #101/#102/#104/#106 overlap shared styles and feature files. Review the intervening commits and preserve those parallel changes before attempting synchronization or any overlapping edits.


## Browser evidence imported — 2026-12-18

Reviewed the merged `main` artifact `docs/a11y/a11y-audit.md` (generated 2026-12-18T19:54:17.995Z, 39 screens) and its RTL/LTR 375px/1440px screenshots. The report identifies confirmed page-level overflow in Contacts, Opportunities board, Websites, Companies table, and English/LTR Dashboard, Company detail, Follow-ups, Imports, Reports and Settings. Exact widths and route/direction groupings are recorded in `layout-audit-matrix.md` as LAY-010 through LAY-014.

These are imported measurements from the merged accessibility-audit workstream, not a fresh test run on PR #93's branch. The report's measured widths do not cover 360, 390, 430, 820 or 1920px. A follow-up inspection found that the audit's `widest` element list does not account for clipping ancestors: many LTR/small-width samples point to the translated closed sidebar, while table/Kanban samples point to descendants inside intended overflow containers. Treat LAY-010–LAY-014 as triage candidates, not confirmed content defects. Verify actual horizontal document drag/scroll and clipping ancestors before making page-specific fixes; do not mask defects with body-level overflow clipping.

The AppShell/CommandPalette source pass now covers the mobile drawer, command palette, notification panel, and global shell composition. Actual open-state sizing, keyboard/focus behavior and viewport screenshots remain part of browser verification.


### Overflow attribution follow-up

Inspected `scripts/a11y/audit.mjs` and the affected route components on current `main`. The audit combines `window.scrollX` movement and document `scrollWidth`, but its first-five `widest` diagnostics do not test whether an element is clipped by an ancestor. Multiple reports name the transformed closed sidebar; Companies/Contacts tables and the Opportunities Kanban board also contain intentionally wide descendants inside `overflow-auto` wrappers. Therefore, the audit output is a triage signal, not enough evidence by itself to justify changing those components. Next verification must inspect actual page scroll range and each candidate's clipping ancestor before implementation.



## Repository status reconciliation — 2026-12-19

- The original layout plan PR #93 is merged, but its continuation checklist remains **in progress**: 26 items checked and 83 unchecked. The checked route inventory entries mean route discovery only; they are not completed visual audits.
- Related issue #12 is closed as completed in GitHub. That tracker state does not override the remaining checklist or establish fresh browser verification.
- PR #101 is closed without merge; PRs #102, #104 and #106 are merged. Do not treat those old overlapping PRs as active work.
- PR #158 is open. Its latest GitHub Actions CI run passed, but browser audit run `50551868957` failed: after auditing public routes, `scripts/a11y/audit.mjs` timed out waiting for `main#crm-main` in `openRoute`. The uploaded artifact is available for diagnosis; no authenticated-route browser evidence is complete.
- Vercel reports an account deployment quota failure (`api-deployments-free-per-day`), which is separate from CI and browser-audit results.
- Continue from the first unchecked checklist requirement after resolving the audit harness failure. Do not infer a percentage from checkbox counts; tasks have different scope and weighting.

## Continuation checkpoint — 2026-12-20

A focused follow-up branch, `fix/public-shell-mobile-navigation-a11y`, was created from the latest `main`. PR #158 is open against `main`; see the verification update below for the current CI and deployment state. It is intentionally scoped to public-shell keyboard accessibility and improving the existing browser-audit coverage; it does not claim to complete the repository-wide layout audit.

### Changes committed on the follow-up branch

- Updated `PublicShell` mobile navigation to use the existing `useFocusTrap` helper while open, expose dialog semantics, support Escape to close, and close after selecting a navigation link.
- Added a closed-state class to the off-canvas public sidebar. The existing shared CSS rule removes the closed mobile drawer from layout/scroll measurement below the desktop breakpoint and restores the sidebar as a desktop grid column.
- Expanded the accessibility audit viewport list to 320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440 and 1920px.
- Added public/legal route coverage for privacy policy, terms, data deletion and its confirmation page, plus a mobile public-navigation dialog pass.
- Added static regression assertions for dialog semantics, focus-trap integration, Escape behavior, public routes and the viewport matrix.

### Verification and limitations

- PR #158 is open and marked **Ready for review**. The current head is `d9b6a9f` (main merged in, the seed-region fix and its guard test, and the audit workflow watching `src/**`); CI, CodeQL and the Browser accessibility audit are green on it.
- GitHub Actions run `50549963020` for that exact code-bearing commit completed successfully. Two later commits only reconcile engineering documentation (`1bdfda0` and `624fd0a`); GitHub Actions did not create a run for those documentation-only pushes, so they are not described as CI-validated. The `Verify application` job passed the repository CI gates, including application/server typechecks, Firebase rules lint, disposable PostgreSQL migrations and tenant-boundary regressions, tooltip regressions, unit/contract/PostgreSQL integration tests, style-layer checks, and the production client build.
- CodeAnt completed review `7d94280f2b3b` against the same head. It identified documentation-status contradictions; those are corrected in this checkpoint. Its nitpicks also repeat the same two status-consistency findings, not separate application-code defects.
- CodeRabbit did not complete a code review: its bot comment reports the free OSS review limit was reached. No CodeRabbit findings should be inferred from that rate-limit response.
- Vercel deployment for the latest inspected head is **rate-limited** with `api-deployments-free-per-day` (over 100 deployments; retry after 24 hours). A Ready Preview was reported for an earlier commit only; it is not evidence that this head deployed.
- The browser accessibility audit now passes on `d9b6a9f`: run `50617103233` (workflow `Browser accessibility audit`) completed **success**, covering the login screen, the four public/legal routes in Arabic RTL, the authenticated screens, the viewport matrix from 320 to 1920, the keyboard walk, the dialog pass, the Kanban board and reduced motion. Earlier runs failed before reaching the authenticated phase; the cause was an application bug, not the harness (see below).
- Keep the Vercel rate limit recorded separately from application build validation: it is an account-wide daily deployment cap, not a code result.

### Browser audit failure diagnosis — run 50551868957

The exact-head run on `292912bd4250434619d046f7b82e3d1d056a5741` completed all four public/legal routes, then Puppeteer timed out waiting for `main#crm-main` inside `openRoute` at `scripts/a11y/audit.mjs:169`. The stack trace points to authenticated route navigation after the public-route pass; it does not by itself prove that `signInThroughTheForm` timed out or identify whether auth, workspace bootstrap, or route rendering caused the missing shell.

On the next run, the audit records the current URL, visible body, alert text, form control types, and root children at this timeout. The browser workflow also uploads local app and Auth emulator logs. These are diagnostics only; authenticated route, viewport, and keyboard evidence remain pending until the full audit succeeds.

### Browser audit failure — root cause and fix

The failure was an application bug in the first-login bootstrap, not the audit harness. Commit `08d2dee` added a strict region rule in `api/_lib/db.ts`: a governorate has no parent, a city's parent is a governorate, an area's parent is a city, and both rows must share a country. Three seeded rows broke it — El Gouna and Sahl Hasheesh pointed straight at the Red Sea governorate, and the North Coast at Matrouh — so the single reference-data batch written after sign-in was rejected with `400 Parent region must be one level above and in the same country`, `ensureWorkspaceAndSeed` threw, and the app rendered its error screen instead of the CRM shell. Puppeteer was waiting for a shell that could not appear.

Fixed in `c972045` (re-parented the three areas under the city they sit in, and writes New Alamein before the North Coast so an ordered batch inserts parents first) and guarded by `tests/seed-regions.test.ts` in `66ffe77`. The audit workflow also only watched a short file list, which is why the commits after `292912bd` produced no run at all; it now watches `src/**` and `api/**`.

Reproduced and verified on a local rig (Postgres, the Auth emulator, Chrome, the real login form): before the fix, sign-in ended on the error screen with the 400 above; after it, sign-in reaches `main#crm-main` and every authenticated route renders with no page errors. The same two commits were split out to PR #181 so `main` stops breaking new workspaces without waiting for this branch.

