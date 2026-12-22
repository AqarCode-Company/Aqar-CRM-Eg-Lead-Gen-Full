# Layout Audit Matrix — PR #93

> This is a source-level audit record, not a claim of browser verification. A route is marked **source inspected** only when its current component was fetched and reviewed for its layout composition. Rendered viewport and RTL/LTR checks remain pending until browser evidence is recorded.

## Route-to-component inventory

| Route / surface | Primary component(s) | Source audit |
|---|---|---|
| `/` | `features/dashboard/DashboardView.tsx` | Source inspected; rendered pending |
| `/prospects` | `features/prospects/ProspectsView.tsx` | Source inspected; rendered pending |
| `/companies` | `features/companies/CompaniesView.tsx` | Source inspected; rendered pending |
| `/companies/:companyId` | `features/companies/CompanyDetailView.tsx` | Source inspected; nested tabs/states and rendered pending |
| `/contacts` | `features/contacts/ContactsView.tsx` | Source inspected; rendered pending |
| `/opportunities` | `features/opportunities/OpportunitiesView.tsx`, `OpportunitiesTable.tsx`, `KanbanBoard.tsx` | Source inspected; table/board rendered pending |
| `/activities`, `/follow-ups` | `features/activities/ActivitiesView.tsx` | Shared component source inspected; both modes rendered pending |
| `/imports` | `features/imports/ImportsView.tsx` | Source inspected; wizard states/rendered pending |
| `/competitors` | `CompetitorsView.tsx`, `CompetitorsOverviewView.tsx`, `CompetitorInsightsView.tsx`, `CompetitorSettingsView.tsx`, `MarketIntelligenceView.tsx`, `CompetitorCompareView.tsx`, `CompetitorImportView.tsx` | Source inspected; all tab states/rendered pending |
| `/competitors/:competitorId` | `features/competitors/CompetitorDetailView.tsx` | Source inspected; rendered pending |
| `/assistant` | `features/assistant/AssistantView.tsx` | Source inspected; rendered pending |
| `/campaigns` | `features/campaigns/CampaignsView.tsx` | Source inspected; rendered pending |
| `/jobs` | `features/jobs/JobsView.tsx` | Source inspected; rendered pending |
| `/social` | `features/social/SocialView.tsx` | Wrapper source inspected; embedded content/rendered pending |
| `/websites` | `features/websites/WebsitesLanding.tsx` | Wrapper source inspected; rendered pending |
| `/websites/pricing` | `features/websites/WebsitePricing.tsx` | Source inspected; rendered pending |
| `/channels` | `features/channels/ChannelSyncView.tsx` | Source inspected; table/card variants rendered pending |
| `/matching` | `features/matching/WorkMatchView.tsx` | Source inspected; rendered pending |
| `/reports` | `features/reports/ReportsView.tsx` | Source inspected; rendered pending |
| `/settings` | `features/settings/SettingsView.tsx` | Source inspected; tabs/sections rendered pending |
| `/style` | `features/style/StyleGuideView.tsx` | Source inspected; rendered pending |
| Unauthenticated | `features/auth/LoginScreen.tsx` | Source inspected; rendered pending |
| Public/legal | `legal/PrivacyPolicy.tsx`, `Terms.tsx`, `DataDeletion.tsx`, `DataDeletionConfirmed.tsx`, `LegalShell.tsx`, `components/layout/PublicShell.tsx` | Source inspected on current `main` for page composition, shared shell, navigation and content structure; rendered viewport/RTL checks pending |
| Global overlays | `QuickAddDialog`, `AssistantWidget`, `ToastProvider`, `ViewBoundary`, `ErrorBoundary`; command palette, notifications and mobile navigation in `AppShell` | Quick-add, assistant, toast and route/error boundary source inspected on current `main`; AppShell overlay integration partly inspected; rendered overlay viewport audit pending |

## Confirmed source-level findings and changes

| ID | Severity | Area | Evidence / root cause | Action |
|---|---|---|---|---|
| LAY-001 | High | Shared grid children | Grid tracks used `minmax(0, 1fr)`, but grid items themselves had no shared `min-inline-size: 0` safeguard. Long/unbreakable child content could still overflow its allocated track. | Added `min-inline-size: 0` to direct children of shared `.crm-grid-2` through `.crm-grid-6`. |
| LAY-002 | Medium | Page stack children | The page stack container had `min-inline-size: 0`, but no consistent child safeguard for nested panels/tables/embedded content. | Added `min-inline-size: 0` to direct `.crm-page-stack` children. |
| LAY-003 | Medium | Page header | Header is a wrapping flex row, but flex children did not have a shared minimum inline-size safeguard; long titles/actions could influence flex sizing. | Added `min-inline-size: 0` to direct `.crm-page-header` children. |
| LAY-004 | Medium | Shared grid breakpoints | Original `.crm-grid-4/5/6` started at two columns even on narrow phones; 5/6 column grids also reached dense tracks early at 64rem. | Earlier PR commit changed all grids to one column by default, then 2/3 at tablet, with 5/6 columns deferred to 80rem. Must validate actual content at each width before considering final. |
| LAY-005 | Medium | Page-level consistency | Several feature screens compose shared `crm-page-stack`/panels but also use local Tailwind spacing and custom flex/grid compositions. This is not automatically wrong; equivalent sections need visual comparison before migrating. | Audit remaining occurrences and normalize only verified equivalent patterns; preserve intentional board/form layouts. |
| LAY-006 | Medium | Dense tables / boards | Companies and opportunities include deliberately wide Kanban/table surfaces; opportunities board uses an internal horizontal scroller, while Companies contains a horizontally scrolling board with fixed-width lanes. | Validate scroll containment and mobile affordances in browser; do not force these into ordinary responsive grids. |
| LAY-007 | Medium | AppShell viewport | Main route scroll content currently uses page-level `overflow-x-hidden`; this may conceal child overflow if a child lacks its own intended scroll container. | No AppShell change made because PR #92 is a separate workstream. Browser-test actual overflow and coordinate any proven fix rather than masking it here. |
| LAY-008 | Medium | KPI card consistency | Dashboard, competitor overview/insights/intelligence, and matching used different card padding, label typography, and value sizing for comparable statistic groups despite an existing shared `.crm-stat` foundation. | Migrated those comparable KPI groups to shared `.crm-stat`, `.crm-stat-label`, and `.crm-stat-value` classes. Intentionally excluded channel sync's last-sync timestamp tile because it is descriptive date content rather than a headline metric; verify visual consistency separately. |
| LAY-009 | Low | Reports OpenAPI panel | OpenAPI panel heading used a non-wrapping flex row with an endpoint label and external action, risking collision at narrow widths. | Enabled wrapping, gap, and min-width safeguards; endpoint label can break safely and its icon no longer shrinks. |
| LAY-010 | Medium | Contacts — audit-reported overflow | The merged browser audit reports 320, 375, 768 and 1024px in RTL and 320, 375 and 768px in English/LTR. Its widest-element samples identify the transformed off-canvas sidebar at the smaller widths; at 1024px they identify the table. The shared `Table` primitive already wraps tables in `overflow-auto`. | Attribution is not yet proven. Treat the small-width results as possible drawer/scrollWidth measurement artifacts; verify actual document drag and ancestor clipping. At 1024px verify whether the table's own scroll region is correctly bounded before changing code. |
| LAY-011 | Medium | Opportunities Kanban — audit-reported overflow | The audit reports 320, 375, 768, 1024, 1280 and 1440px in RTL, and 320, 375 and 768px in English/LTR. Samples at 320–768 identify the transformed off-canvas sidebar; samples at 1024+ identify the board's `min-w-max` descendants inside `.crm-scroll-surface.overflow-auto`. | Do not classify the board's intentionally wide lanes as a page defect without checking the scroll container's computed width and clipping ancestor. Verify actual document drag separately from expected board-internal scrolling. |
| LAY-012 | Medium | Websites — audit-reported overflow | The audit reports 768 and 1024px in RTL. At 768px the widest sample is the transformed off-canvas sidebar; at 1024px it is the website section's `inline-flex` segmented-control row. | The 768px result may be a drawer/scrollWidth artifact. At 1024px inspect the segmented control's available width and whether its parent intentionally provides a bounded scroll/wrap treatment. |
| LAY-013 | Medium | Companies table — audit-reported overflow | The audit reports 1024, 1280 and 1440px in RTL; English/LTR 320, 375 and 768px samples identify only the transformed off-canvas sidebar. RTL samples identify the table itself, which is rendered through the shared `.crm-table.overflow-auto` wrapper. | Verify that the table wrapper is bounded by the route content and that horizontal scrolling remains inside it. Do not treat a wide table child as page overflow until its clipping ancestor and actual `window.scrollX` movement are checked. |
| LAY-014 | Low | English/LTR route surfaces — likely shared measurement artifact | Dashboard, Companies table, Company detail, Contacts, Opportunities board, Follow-ups, Imports, Reports and Settings report 320, 375 and/or 768px overflow. For the inspected records, the first widest element is consistently the translated off-canvas `.crm-shell-sidebar`, not route content. | Treat these as one shared shell/drawer attribution issue until real viewport dragging or an un-clipped route element proves otherwise. Do not create duplicate per-page fixes for the same transformed drawer. |

## Remaining audit work

- [x] Inspect source-level grid usage across primary routes and identify KPI/filter/wizard groups that should remain distinct.
- [ ] Inspect remaining nested/conditional subviews and public/legal page components.
- [ ] Record exact per-page grid/card/filter/table exceptions and whether each is intentional.
- [ ] Inspect public/legal page components and global overlays.
- [ ] Add tests for shared layout contracts where the current test setup supports reliable assertions.
- [ ] Verify KPI groups visually at phone/tablet/desktop widths; shared classes are aligned at source level but not yet browser-verified.
- [ ] Capture browser evidence for every route and viewport in the PR requirements.
- [ ] Validate RTL/LTR and longer Arabic/English labels.
- [ ] Run and record test, lint, typecheck, style-layer, and production build commands.

## Browser verification matrix

No browser-based viewport checks have been run yet. Do not mark any cell complete without a screenshot or a recorded browser inspection.

| Route group | 320–430px | 768–820px | 1024px | 1280–1920px | RTL/LTR |
|---|---|---|---|---|---|
| Dashboard / prospects | Pending | Pending | Pending | Pending | Pending |
| Companies / company detail | Pending | Pending | Pending | Pending | Pending |
| Contacts / opportunities | Pending | Pending | Pending | Pending | Pending |
| Activities / follow-ups / imports | Pending | Pending | Pending | Pending | Pending |
| Competitors and all tabs/details | Pending | Pending | Pending | Pending | Pending |
| Assistant / campaigns / jobs / social | Pending | Pending | Pending | Pending | Pending |
| Websites / pricing / channels / matching | Pending | Pending | Pending | Pending | Pending |
| Reports / settings / style guide | Pending | Pending | Pending | Pending | Pending |
| Login / legal / global overlays | Pending | Pending | Pending | Pending | Pending |


## Continuation source-inspection checkpoint — 2026-12-18

The following public and cross-route surfaces were inspected at source level against the current `main` branch after PR #100 merged:

- Public/legal: `PrivacyPolicy`, `Terms`, `DataDeletion`, `DataDeletionConfirmed`, `LegalShell`, `PublicShell`, and `legalConfig`.
- Authentication and failure/loading surfaces: `LoginScreen`, `ViewBoundary`, and `ErrorBoundary`.
- Global overlays: `QuickAddDialog`, `AssistantWidget`, and `ToastProvider`. `AppShell` was inspected for route integration and overlay ownership; command palette, notifications and mobile-navigation internals still need a dedicated pass.
- The public shell intentionally renders without authentication and uses an RTL document wrapper; legal content is composed through shared shell/section components. Login has a language toggle and bounded central form. These are source observations only, not rendered validation.
- Candidate to validate (not a confirmed defect): the toast container combines a logical end inset with `w-full`; inspect its actual computed width and left/right edge at 320–430px before changing its positioning.
- No browser screenshots, keyboard walk, console review, or viewport measurements were produced by this source inspection.

## Current integration constraints

- PR #100 is merged into `main`; do not reimplement its accessibility-audit work.
- At the latest compare, this PR branch is 22 commits ahead and 58 commits behind `main`. The base has moved substantially since the earlier 16/29 checkpoint.
- PRs #101, #102, #104 and #106 remain separate open workstreams touching shared primitives and/or reports/company-detail surfaces. Preserve their changes and reconcile against the latest base before editing overlapping files.
- Keep this PR Draft. No synchronization, merge, or browser-verification claim is implied by this documentation update.


## Browser evidence imported from merged accessibility audit

The current `main` branch contains `docs/a11y/a11y-audit.md`, generated by `scripts/a11y/audit.mjs` at **2026-12-18 19:54:17 UTC**, covering 39 screens. This is real browser evidence from the merged PR #100 workstream and can seed the layout remediation queue; it is not a new verification run for PR #93.

Confirmed page-level horizontal-overflow targets from that report:

| Route / state | Direction/theme | Reported widths |
|---|---|---|
| Contacts | Arabic RTL, dark/light | 320, 375, 768, 1024 |
| Contacts | English LTR | 320, 375, 768 |
| Opportunities board | Arabic RTL, dark/light | 320, 375, 768, 1024, 1280, 1440 |
| Opportunities board | English LTR | 320, 375, 768 |
| Websites | Arabic RTL | 768, 1024 |
| Companies table | Arabic RTL, dark/light | 1024, 1280, 1440 |
| Companies table | English LTR | 320, 375, 768 |
| Dashboard, Company detail, Follow-ups, Imports, Reports, Settings | English LTR | 320, 375, 768 |

The audit report records 0 serious/critical axe violations, but also records 14 interactive nodes without accessible names, 796 tab stops without a detected focus ring, and 385 targets below 24×24. Those accessibility findings belong to their dedicated remediation workstream; they must not be mistaken for proof that layout is complete.

**Important attribution caveat:** `scripts/a11y/audit.mjs` calculates overflow using document scroll offsets and `documentElement.scrollWidth`, then reports the first five elements whose bounding rectangles cross the viewport. It does not account for clipping ancestors when listing those elements. Several results therefore point to the translated, closed mobile sidebar, while other results point to wide descendants inside intentional `overflow-auto` table/board surfaces. These measurements are valid triage signals, but the `widest` list alone does not establish a user-visible page defect or identify its root cause. Validate actual page-level drag/scroll and inspect the clipping ancestor before classifying or fixing each route.

The audit includes RTL/LTR screenshots at 375px and 1440px under `docs/a11y/screens/`. The automated overflow measurements cover 320, 375, 768, 1024, 1280 and 1440px, not the full PR #93 viewport matrix (360, 390, 430, 820, 1920 are still unmeasured).


## Root-cause triage update — 2026-12-18

A second pass inspected the merged audit's overflow implementation and the affected route components:

- `overflowAt()` combines horizontal `window.scrollX` movement with `documentElement.scrollWidth - clientWidth`; the diagnostic `widest` list then reports bounding boxes without checking clipping ancestors. A transformed, closed `.crm-shell-sidebar` appears as the first out-of-viewport element across multiple routes/directions.
- Contacts renders its table through the shared `Table` component, whose wrapper is `w-full overflow-auto`; its small-width audit samples primarily point at the closed drawer, not contact cards.
- Opportunities renders a deliberately wide Kanban board: `.crm-scroll-surface.overflow-auto` contains a `.min-w-max` board. The board's internal horizontal scroll is intentional; confirm its outer width is bounded before calling it page overflow.
- Websites uses a `SegmentedControl` for its section tabs. The 1024px audit sample points at the tab row; the 768px sample points at the closed drawer.
- Companies table samples point at the table itself, but the shared `Table` wrapper is already an overflow container. Its bounding box may extend inside that scroll region without the document being scrollable.

**Classification:** the merged report supplies useful browser measurements, but LAY-010–LAY-014 are now explicitly triage candidates rather than confirmed content defects. Before implementing fixes, capture `window.scrollX`/document scroll range, inspect each candidate's clipping ancestor, and verify the page can actually be dragged sideways. Keep intentional table and Kanban scrolling intact.


## Verification update — PR #158 (2026-12-20)

- PR #158, `fix(a11y): harden public mobile navigation and audit coverage`, is open and **Ready for review**. The latest code-bearing commit with a verified CI result is `31e27c15b003a38c04443290187aa18b79c8a5fb`.
- GitHub Actions run `50549963020` for that code-bearing commit completed successfully. Two later commits (`1bdfda0`, `624fd0a`) only update these engineering records; no new GitHub Actions run was created for those documentation-only pushes. Do not claim CI validation for those later commits. The `Verify application` job passed application/server typechecks, Firebase rules lint, disposable PostgreSQL migrations, tenant-boundary security regressions, tooltip regressions, unit/contract/PostgreSQL integration tests, style-layer checks, and the production client build.
- CodeAnt review `7d94280f2b3b` completed against that same head and flagged stale/conflicting status statements in this documentation. The checkpoint has been reconciled to one current status per service and commit.
- CodeRabbit's bot reported its free OSS review limit was reached. It did not produce a substantive code review; no findings or approval are implied.
- Vercel's latest inspected status is **Failure — deployment rate limited** (`api-deployments-free-per-day`, over 100 deployments; retry after 24 hours). A Ready Preview existed for an earlier commit and does not validate this head.
- The public/legal route and 11-width checks are implemented in the audit harness, but no runtime browser audit or keyboard walkthrough has been executed for this branch. Browser viewport and keyboard evidence remains **Pending**.
- Source inspection confirms the existing focus-trap utility restores focus to the opener and the closed-sidebar CSS hides the mobile drawer while retaining its desktop grid-column behavior. This is source inspection, not runtime proof.
- Merge gate: CI passed for the recorded head, but do not merge until browser accessibility evidence and human review are complete. Treat Vercel rate limiting as an infrastructure constraint, not as a successful deployment or an application build failure.
