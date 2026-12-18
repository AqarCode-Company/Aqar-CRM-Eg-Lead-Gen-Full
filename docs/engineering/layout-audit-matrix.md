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
| LAY-010 | High | Contacts — page-level overflow | The merged browser audit (`docs/a11y-audit.md`, generated 2026-12-18 19:54 UTC) reports page-level horizontal overflow at 320, 375, 768 and 1024px in RTL; the English/LTR screen also overflows at 320, 375 and 768px. | Confirmed regression target. Trace the widest rendered element to its owning control/table/container, then confine intentional horizontal scrolling to that surface. Do not hide body overflow. |
| LAY-011 | High | Opportunities Kanban — page-level overflow | The merged browser audit reports page-level horizontal overflow at 320, 375, 768, 1024, 1280 and 1440px in RTL, and 320, 375 and 768px in English/LTR. | Confirmed regression target. Preserve intentional lane scrolling but prevent it from expanding the page; validate scroll container width and touch affordance. |
| LAY-012 | Medium | Websites — page-level overflow | The merged browser audit reports page-level horizontal overflow at 768 and 1024px in RTL. | Confirmed regression target. Inspect embedded website/pricing surface sizing and intermediate breakpoint behavior; fix the owning child rather than clipping the page. |
| LAY-013 | Medium | Companies table — page-level overflow | The merged browser audit reports page-level horizontal overflow at 1024, 1280 and 1440px in RTL; the English/LTR screen reports overflow at 320, 375 and 768px. | Confirmed regression target. Distinguish intentional table scrolling from page overflow and verify the table wrapper owns the scroll in both directions. |
| LAY-014 | High | Multiple English/LTR route surfaces | The merged browser audit summary reports page-level overflow at 320, 375 and 768px for Dashboard, Company detail, Follow-ups, Imports, Reports and Settings in English/LTR. | Confirmed cross-route regression targets. Inspect each route's intrinsic sizing and direction-sensitive flex/grid children; record per-route root causes before remediation. |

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
- At the latest compare, this PR branch is 16 commits ahead and 53 commits behind `main`. The base has moved substantially since the earlier 16/29 checkpoint.
- PRs #101, #102, #104 and #106 remain separate open workstreams touching shared primitives and/or reports/company-detail surfaces. Preserve their changes and reconcile against the latest base before editing overlapping files.
- Keep this PR Draft. No synchronization, merge, or browser-verification claim is implied by this documentation update.


## Browser evidence imported from merged accessibility audit

The current `main` branch contains `docs/a11y-audit.md`, generated by `scripts/a11y/audit.mjs` at **2026-12-18 19:54:17 UTC**, covering 39 screens. This is real browser evidence from the merged PR #100 workstream and can seed the layout remediation queue; it is not a new verification run for PR #93.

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

The audit includes RTL/LTR screenshots at 375px and 1440px under `docs/a11y/screens/`. The automated overflow measurements cover 320, 375, 768, 1024, 1280 and 1440px, not the full PR #93 viewport matrix (360, 390, 430, 820, 1920 are still unmeasured).
