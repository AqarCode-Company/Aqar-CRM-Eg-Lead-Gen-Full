# Feature Inventory

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** `src/features/*`, `src/legal/*`, `src/firebase/*`, [api/_lib](../../api/_lib), [db/migrations](../../db/migrations), [domain/requirements-traceability.md](../domain/requirements-traceability.md), [architecture/domain-ownership-matrix.md](../architecture/domain-ownership-matrix.md).
- **Status:** every feature module in the repository is listed. `Existing` means implemented here with evidence; `Proposed` means the mission names it but no implementation is verified.

## Existing features

| Feature module | Capabilities verified in source | Persistence / API evidence | Destination app | Baseline tests |
|---|---|---|---|---|
| `dashboard` | workspace metrics, revenue breakdown, revenue forecast, quick navigation | `dashboard` action; `charts/RevenueBreakdownChart`, `charts/RevenueForecastWidget` | crm-sales | — |
| `prospects` | prospect overview, list, stage change | `prospects-overview`, `prospects-list`, `prospect-stage` | crm-sales | `e2e/journey.mjs` changes a prospect stage |
| `companies` | list, detail, create/edit form, timeline, email composer | `companies-page`, generic CRUD, `comms-timeline` | crm-sales | `e2e/journey.mjs`; `tests/crm-core.test.ts` |
| `contacts` | contact list with company context | `contacts-page` | crm-sales | — |
| `opportunities` | kanban board, table view, board grouping, stage transitions | `board` + stage transition | crm-sales | — |
| `activities` | activity list; follow-up mode with completion and scheduling | generic CRUD via `crmService` | crm-sales | — |
| `imports` | CSV / XLSX / Google Sheets intake, column mapping, mapping templates, import batches and rows | `importService`, `POST /api/sheets/fetch`, `papaparse`, SheetJS via `xlsxParse.worker` | growth-operations (screen); engine shared | `csvParse`, `xlsxParse` unit tests |
| `competitors` | directory, overview, detail, import, compare, market intelligence, insights, settings, finding → CRM conversion | migration `0001_competitor_intelligence`; `competitor-*` actions; `ConvertFindingDialog` | market-research | 6 test files in `src/features/competitors/__tests__` |
| `assistant` | chat, providers and models, provider test/probe, skills, evaluations, proposals (internal AI change proposals), widget | `assistant-*` actions; `proposalApply` transaction | decision required (screen); backend keeps the capability | `providerFailure.test.ts`, `assistantTools.test.ts`, `skillEval.test.ts` |
| `campaigns` | campaigns, ICP profiles, offer sources, campaign signals, approval | migration `0007_campaigns`, `0009_icp_profiles`; `campaign-*`, `icp-*`, `offer-sources` | growth-operations | — |
| `jobs` | extraction/background jobs: create, step, stop, inspect | migration `0010_jobs`; `job-*` | decision required (screen) | — |
| `social` | accounts + OAuth, calendars, AI generation steps, approval, scheduling, publishing, replies inbox, reply drafting/sending, metrics, ads, report, chatbots (WhatsApp/Telegram/Meta), WhatsApp templates | migrations `0011`–`0013`, `0016`, `0018`, `0026`, `0027`, `0033`; `social-*`, `chatbot-*`, `templates-*`; Meta Graph, Telegram, Resend | growth-operations | `socialErrors.test.ts` + ~20 `api/_lib/social*.test.ts` |
| `websites` | website landing, quote builder, proposal sheet, add-ons, pricing presets, prompt examples, public pricing read | migrations `0017`, `0022`; `website-pricing-*`, `website-addons-*`, `GET /api/db/website-pricing-public` | commercial-hub (proposed) | 5 test files in `src/features/websites` |
| `channels` | calendar/feed channels: add, remove, rotate token, sync, public feed, inbound | migrations `0013`, `0020`, `0024`, `0028`, `0029`; `channel-feed-*`; `/api/channels/feed` | growth-operations | `channelSync.test.ts`, `channelFeeds.test.ts`, integration suites |
| `matching` | work posts, match profile, match results, post status | migration `0021_work_matching`; `work-*` | growth-operations (proposed) | `workMatch.test.ts`, `workMatching.test.ts` |
| `reports` | operational reporting over CRM data, audit log, API contract link | generic audit reads; `GET /api/v1/openapi.json` | crm-sales (proposed) | — |
| `settings` | workspace profile, reference data (sectors, countries, regions, pipeline stages, sources, tags), API token mint/revoke | generic CRUD, `api-token-*`, `seedService` | packages (workspace settings) + backend | — |
| `ideas` | idea capture, lifecycle transitions, conversion to research project / solution / opportunity | migration `0034_ideas`; `crm.ideas`; `idea-*` | venture-studio | `api/_lib/ideas.test.ts`, `ideas.integration.test.ts` |
| `style` | design-system reference page | none | `packages/ui` | `primitives.guard.test.ts`, `PageHeader.test.tsx` |
| `auth` | sign-in screen, auth-not-configured state, emulator support | Firebase Auth | `packages/auth` | `config.test.ts`, `errors.test.ts`, `emulator.test.ts` |
| `legal` (4 pages) | privacy policy, terms, data deletion, deletion confirmed | static, no auth | public/legal | — |

## Cross-cutting capabilities (not routes)

| Capability | Evidence | Destination |
|---|---|---|
| Quick Add (company + related records) | `features/quick-add/QuickAddDialog.tsx`, `crmService` | crm-sales |
| Global search / command palette | `components/layout/CommandPalette.tsx`, `global-search` action | `packages/navigation` + backend |
| Notifications | `AppShell`, `notifications` action | `packages/navigation` + backend |
| Attachments | `features/companies` composer, `attachments` in generic write path | crm-sales UI + backend |
| Audit history | `services/auditService.ts`, audit tables | backend; UI per app |
| API tokens | `assistantService` token actions, `lib/apiTokenScopes.ts`, migration `0031` | `packages/permissions` (scopes) + backend |
| i18n (ar/en) | `src/i18n/{ar,en}.json`, `I18nContext` sets `documentElement.dir` | `packages/i18n` |
| Design tokens / style layer | `src/styles/{tokens,primitives,base}.css`, `scripts/check-style-layer.mjs` | `packages/design-tokens`, `packages/ui` |
| Motion + reduced motion | `src/lib/motion.ts`, `MotionConfig reducedMotion="user"` | `packages/ui` |
| SEO / metadata | `scripts/generate-public-seo.mjs`, `scripts/verify-build-assets.mjs`, `public/` | per-app Next.js metadata |
| Observability | `api/_lib/metrics.ts`, `ops/alerts.json`, `scripts/check-alerts.mjs` | `packages/telemetry` + backend |

## Proposed capabilities with no implementation in this repository

These are named by the mission and are **not** implemented at the inspected ref. They must not be reported as existing, and none may add schema before the domain review the epic requires.

| Proposed capability | Where the mission puts it | Current evidence |
|---|---|---|
| Research projects, objectives, questions, hypotheses, findings lifecycle, validation results, conclusions, research reports | market-research | Competitor findings, market needs/pains and evidence links exist; no research-project aggregate. `docs/domain/requirements-traceability.md` records the gap. |
| Solution workspace, solution brief, requirements, features, scope, feasibility, risk, alternatives, versions, approval, delivery blueprint | solution-studio | None. No aggregate, no table, no route. |
| Product catalog, service catalog, pricing plans, add-ons, packages, cost calculator, proposal builder/templates/versions/items, commercial terms, discounts, proposal approval/acceptance/revision | commercial-hub | `website_pricing_*` is website pricing configuration; `assistant_proposals` is an internal AI change proposal. Neither is a client-facing `CommercialProposal`. |
| Sales handover, client onboarding and the rest of the post-sale lifecycle | delivery-success | Company, contact, activity and comms records cover part of the lifecycle; no handover or onboarding entity. |
| Venture Studio beyond ideas | venture-studio | Ideas exist (see above). Any venture/portfolio concept beyond the idea aggregate is not implemented. |
| Growth & Operations beyond campaigns/social/channels/matching | growth-operations | The four existing modules are listed above; nothing else is verified. |

## Unmapped items (findings, not silent drops)

| Item | Why it is unmapped | Recorded in |
|---|---|---|
| `src/components/ui/WebsiteLink.tsx` | Not reachable in the literal static import graph from `App.tsx` (88 TSX scanned, 86 reached). A candidate, not proven dead. | risk register R-11 |
| `@google/genai` dependency, `GEMINI_API_KEY` | Declared in `package.json`/`.env.example`, no import in `src/`, `api/` or `scripts/`. | risk register R-12 |
| Firestore artefacts (`firestore.rules`, `firebase.json`, `.firecrawl`, `scripts/migrate-firestore.mjs`, `scripts/dump-firestore.py`) | The runtime persists to PostgreSQL; `firestore.rules` is still linted by `npm run lint` and CI. | risk register R-13 |
| `scripts/a11y/_explore.mjs`, `scripts/a11y/_ovf3.mjs` | Scratch scripts next to the real audit. | risk register R-14 |
| `docs/pr/*.md` | Historical PR bodies for issues 12–21. | documentation, not code |
