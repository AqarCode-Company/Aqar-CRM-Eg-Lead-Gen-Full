# Route Inventory and Route-to-App Map

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** [src/App.tsx](../../src/App.tsx) (`ROUTE_PATHS`, `readLocation`, `locationPath`, `PUBLIC_PAGES`), [src/components/layout/AppShell.tsx](../../src/components/layout/AppShell.tsx), [frontend-business-journey-baseline.md](../architecture/frontend-business-journey-baseline.md), [frontend-navigation-architecture.md](../architecture/frontend-navigation-architecture.md).
- **Status:** complete route registry. Destination column is this phase's addition.

## How routing works today

Routing is hand-rolled in `src/App.tsx`, not a router library:

- `ROUTE_PATHS` maps 19 navigation keys to URL paths.
- `readLocation()` parses `window.location.pathname` on mount and on `popstate`; `locationPath()` writes the URL with `history.pushState`.
- Detail and sub-state are **partly** in the URL: `/companies/:id`, `/competitors/:id`, `/websites/pricing`. Everything else (competitor sub-workspace, social sub-panel, filters, dialogs) is component state and is **not** addressable.
- Four public pages are matched **before** authentication and render outside `AuthProvider`.

This matters for Next.js: the SPA catch-all rewrite in `vercel.json` and the client-side path parsing both disappear in App Router. Every URL above must keep resolving, including the ones that are currently only component state and are therefore at risk of being lost in a file-system router.

## Authenticated routes

| # | Route key | URL | Screen (verified composition) | Primary service | Destination app | Baseline evidence |
|---|---|---|---|---|---|---|
| 1 | dashboard | `/` | `DashboardView` | `crmService` (`dashboard`) | crm-sales | `DashboardView`; docs baseline |
| 2 | prospects | `/prospects` | `ProspectsView` | `prospectService` | crm-sales | `e2e/journey.mjs` opens this route |
| 3 | companies | `/companies` | `CompaniesView` | `crmService` (`companies-page`) | crm-sales | `e2e/journey.mjs` opens this route |
| 3a | companies (detail) | `/companies/:id` | `CompanyDetailView` + `CompanyFormDialog`, `CompanyTimeline`, `EmailComposerDialog` | `crmService`, `commsService` | crm-sales | nested URL state; direct link + back button |
| 4 | contacts | `/contacts` | `ContactsView` | `crmService` (`contacts-page`) | crm-sales | — |
| 5 | opportunities | `/opportunities` | `OpportunitiesView` + `KanbanBoard`, `OpportunitiesTable`, `boardGrouping` | `crmService` (`board`, stage transition) | crm-sales | — |
| 6 | activities | `/activities` | `ActivitiesView` mode=`activities` | `crmService` | crm-sales | one component, two routes |
| 7 | follow-ups | `/follow-ups` | `ActivitiesView` mode=`follow-ups` | `crmService` | crm-sales | one component, two routes |
| 8 | imports | `/imports` | `ImportsView` + `FilePicker` | `importService`, `POST /api/sheets/fetch` | growth-operations (screen); import engine → `packages/*` + backend | SheetJS/papaparse workers |
| 9 | competitors | `/competitors` | segmented: `CompetitorsView`, `CompetitorsOverviewView`, `CompetitorImportView`, `CompetitorCompareView`, `MarketIntelligenceView`, `CompetitorInsightsView`, `CompetitorSettingsView` | `competitorService`, `competitorImportService`, `crmService` | market-research | 6 test files under `src/features/competitors/__tests__` |
| 9a | competitors (detail) | `/competitors/:id` | `CompetitorDetailView` (+ `ConvertFindingDialog`, `WebsiteBuilderField`) | `competitorService` | market-research | nested URL state |
| 9b | competitor sub-workspace | — (in-memory) | `competitorView` state in `App.tsx` | — | market-research | **not URL-addressable today**; risk R-09 |
| 10 | assistant | `/assistant` | `AssistantView` + `ProviderCard`, `SkillsPanel` | `assistantService`, `proposalApplyService` | decision required (see below) | assistant tests in `api/_lib` |
| 11 | campaigns | `/campaigns` | `CampaignsView` | `campaignService` | growth-operations | — |
| 12 | jobs | `/jobs` | `JobsView` | `jobsService` | decision required (see below) | — |
| 13 | social | `/social` | `SocialView` composing `AccountsPanel`, `ApprovalPanel`, `CalendarPanel`, `ChatbotsPanel`, `InboxPanel`, `PostEditor`, `ReportPanel`, `TemplatesPanel`, `SocialNotice` | `socialService`, `chatbotService`, `templateService`, `campaignService` | growth-operations | social panels are not URL-addressable; risk R-09 |
| 14 | websites | `/websites` | `WebsitesLanding` → `WebsitesView`, `QuoteBuilder`, `ProposalSheet`, `WebsiteAddonsEditor` | direct `pgClient.callApi` + `GET /api/db/website-pricing-public` | commercial-hub (proposed, decision required) | 5 test files under `src/features/websites` |
| 14a | websites (pricing) | `/websites/pricing` | `WebsitePricing` | `website-pricing-*` actions | commercial-hub (proposed) | nested URL state, admin-gated by `PRICING_ADMIN_UIDS` |
| 15 | channels | `/channels` | `ChannelSyncView` | `channelService` | growth-operations | `channel-feeds` actions + public feed endpoint |
| 16 | matching | `/matching` | `WorkMatchView` | `workMatchingService` | growth-operations (proposed, decision required) | — |
| 17 | reports | `/reports` | `ReportsView` | `crmService` (audit log) + `GET /api/v1/openapi.json` | crm-sales (proposed) | — |
| 18 | settings | `/settings` | `SettingsView` + `TabNav` | `crmService`, `seedService` | packages (workspace settings) + backend | API token management lives here |
| 19 | style | `/style` | `StyleGuideView` | none | `packages/ui` (design-system reference) | decision required: user-facing or dev-only |

Route count check: 19 keys, of which `activities`/`follow-ups` share one component and `companies`, `competitors`, `websites` each carry a nested URL state.

## Non-route surfaces (must survive the migration)

| Surface | Where it mounts | Destination |
|---|---|---|
| `QuickAddDialog` | shell, opened from `AppShell` | crm-sales (shared shell action) |
| `AssistantWidget` | shell, lazy, every authenticated screen | decision required — cross-app surface |
| `CommandPalette` / global search | `AppShell` | `packages/navigation` + backend `global-search` action |
| Notifications | `AppShell` | `packages/navigation` + backend `notifications` action |
| Locale + theme controls | `AppShell` | `packages/i18n`, `packages/design-tokens` |
| `LoginScreen`, `AuthNotConfigured` | unauthenticated branch of `App.tsx` | `packages/auth` (one implementation, seven apps) |
| `ErrorBoundary`, `ViewBoundary`, `SectionBoundary`, `ToastProvider` | app root and route level | `packages/ui` |

## Public pages (no account required)

| URL | Component | Why it exists | Destination |
|---|---|---|---|
| `/privacy-policy` | `legal/PrivacyPolicy` via `LegalShell` | Meta app review and visitor transparency | `public/legal` |
| `/terms` | `legal/Terms` | Meta app review | `public/legal` |
| `/data-deletion` | `legal/DataDeletion` | Meta data-deletion requirement | `public/legal` |
| `/data-deletion/confirmed` | `legal/DataDeletionConfirmed` | callback landing | `public/legal` |

These render outside `AuthProvider` and outside the SPA shell. `vercel.json` rewrites each to its own `index.html`, so they are real static pages today, not client routes. `docs/social-media-service.md` and the Meta integration depend on these exact URLs staying reachable at the domain Meta has registered.

**Decision required:** whether the legal pages are served once from a canonical surface (`aqarcode.com`) and referenced by every app, or duplicated per app. Duplicating them per app multiplies the URLs that must be registered with Meta; serving them once keeps one registration but makes the apps depend on a host they do not own. The repository does not settle this.

## Destination gaps

| Item | Problem | Action |
|---|---|---|
| `/assistant` | It is a workspace-wide AI surface, not a business-journey screen. The mission lists Assistant capabilities under preserved features but does not assign the screen to an app. | Decision required. Options: (a) shared platform package + a settings-level screen in every app; (b) a section inside Venture Studio; (c) stay in CRM & Sales. |
| `/jobs` | Extraction and background-job operations are used by competitor import and campaign work. Operational, not a business journey. | Decision required. Proposal: screen in growth-operations, execution stays in backend. |
| `/reports` | Operational reporting over CRM data today. | Proposal: crm-sales; cross-app reporting is a later, separate decision. |
| `/style` | Design-system reference. | Proposal: move behind `packages/ui` docs; keep the URL alive until a decision is made. |
| Competitor sub-workspaces and social panels | Not URL-addressable, so a file-system router has nothing to map them to. | Must be given real URLs in the owning app or explicitly preserved as in-app state; risk R-09. |
