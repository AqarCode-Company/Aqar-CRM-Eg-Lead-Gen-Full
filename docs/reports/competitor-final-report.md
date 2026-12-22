# Competitor management and competitive intelligence: final report

Written 2026-12-17. Repository `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`, branch `main`.

## 1. Features implemented

- **Competitor directory** with Arabic-normalised search, status and type filters, sortable columns, create, archive, and a count.
- **Competitor record** with services and pricing observations, market presence, digital presence and technology claims, verified sources, findings, and the companies it built for.
- **Module overview** built only from counts the server returns: totals, status and type distributions, verification freshness, findings by status, recently updated.
- **Import centre**: uploaded workbook, Google Sheets link or pasted rows; column mapping; preview of rows to create, rows to reject and duplicates; explicit confirm; the import writes its own batch history.
- **Comparison** of two to four competitors side by side: status, services, markets, capability flags, pricing, missing data.
- **Market intelligence**: needs and pains in the market's own words with coverage, gaps, cost and our answer.
- **Findings engine**: detection over needs, pains and capability coverage; a finding carries its reasoning and confidence and stays a suggestion until approved; approved findings convert into real opportunities on a press.
- **Insights** screen: uncovered needs, costly pains, never-verified competitors, evidence on record.
- **Module settings**: name review queue and the import-history state.
- **Website builder link** on the company record: pick the competitor that built the hotel's site, create it inline if it is new, one link per company, removable from either side, with a count and stage list on the competitor side.

## 2. Files created

Screens: `src/features/competitors/` — `CompetitorsView`, `CompetitorDetailView`, `CompetitorsOverviewView`, `CompetitorImportView`, `CompetitorCompareView`, `MarketIntelligenceView`, `CompetitorInsightsView`, `CompetitorSettingsView`, `WebsiteBuilderField`, `ConvertFindingDialog`.

Logic and data: `src/lib/competitorImport.ts`, `competitorFindings.ts`, `competitorLabels.ts`, `competitorValidation.ts`; `src/services/competitorService.ts`, `competitorImportService.ts`, `competitorAudit.ts`; `src/types/competitor.ts`.

API: `api/db/competitor-overview.ts`, `competitor-detail.ts`, `competitor-compare.ts`, `market-insights.ts`, `competitor-capability-coverage.ts`.

Database: `db/migrations/0001_competitor_intelligence.sql` and `.down.sql`; `scripts/apply-migrations.mjs`.

Tests: `src/lib/competitorValidation.test.ts`, `competitorImport.test.ts`, `competitorFindings.test.ts`, `competitorFlow.test.ts`; `src/services/competitorAudit.test.ts`; `api/_lib/dbCompetitor.test.ts`.

Docs: `docs/domain/competitor-intelligence.md`, `docs/reports/competitor-acceptance.md`, this report.

## 3. Files modified

`api/_lib/db.ts` (collection registry, competitor SQL, four read actions plus coverage), `api/_lib/openapiSpec.ts`, `api/_lib/apiHandlers.ts` (+ its test), `db/schema.sql`, `src/App.tsx` (routes), `src/components/layout/AppShell.tsx` (nav group), `src/components/ui/Primitives.tsx` (file input), `src/i18n/ar.json` and `en.json` (all module strings), `src/features/companies/CompanyDetailView.tsx` (the builder field and a header fix), `src/lib/requestSequence.ts` (+ test), and the CRM screens touched by the earlier interface-defect work in this branch.

## 4. Database tables added or modified

Added, all scoped by `workspace_id`: `competitors`, `competitor_services`, `competitor_market_presence`, `competitor_digital_presence`, `competitor_tech_claims`, `competitor_pricing_observations`, `competitor_reviews`, `evidence_sources`, `competitor_evidence_links`, `competitor_company_links`, `market_needs`, `market_pains`, `competitor_findings`.

Modified: `import_batches` and `import_rows` each gained a nullable `entity_type` column with an explicit backfill to `'company'`, plus a composite index on `(workspace_id, entity_type)`. No other existing table was altered, dropped, renamed or retyped.

Applied to the live database on 2026-12-17 in one transaction of 36 statements, then verified by `information_schema`: 13 new tables, 34 indexes, 32 CRM tables total.

## 5. Relationships

- `competitors.workspace_id → workspaces.id`
- every competitor child table `→ competitors.id` on delete cascade
- `competitor_evidence_links.source_id → evidence_sources.id`
- `competitor_company_links.company_id → companies.id` — the only path between competitors and CRM companies
- `competitor_pricing_observations.service_id → competitor_services.id`
- `market_needs.source_id`, `market_pains.source_id → evidence_sources.id`
- `competitor_findings.converted_opportunity_id` records the opportunity a finding produced (no foreign key: an opportunity can be deleted without destroying the finding's history)

## 6. API endpoints added

`POST /api/db/competitor-overview`, `/competitor-detail`, `/competitor-compare`, `/market-insights`, `/competitor-capability-coverage`. All authenticated, workspace derived from the token, documented in `api/_lib/openapiSpec.ts`. Reads for competitor records also go through the existing collection endpoints (`query`, `get`, `write`), which enforce the same scope.

## 7. Frontend pages and components

One route group `/competitors` with seven views behind a segmented control, plus `/competitors/:id` for a record; a sidebar group "استخبارات السوق / Market intelligence"; and the builder field on the company record. Built from the existing primitives (`Table`, `SortableTableHead`, `Dialog`, `Select`, `FormField`, `TabNav`, `SegmentedControl`, `StatusText`, `EmptyState`, `LoadingState`, `ErrorState`, `FileInput`).

## 8. Import capabilities

Workbook, sheet link or pasted rows; column auto-mapping with manual override; tri-state capability cells with the note kept; prices kept as prose with numbers parsed only where stated; duplicates reported, never merged; an empty mapped column fails the import; batch and row history written through the app's own tables.

## 9. Security changes

No change to authentication. The module adds no new trust boundary: every read and write is scoped by the workspace the server derives from the verified token, and the module's own SQL binds that workspace. No competitor data is readable across workspaces. RLS is not used in this schema; scoping is enforced in the API layer, as it is for the rest of the CRM.

## 10. Tests executed

`npx vitest run`: **260 passed, 5 skipped, 0 failed** (265 total).
`npx tsc --noEmit`: clean.
`npm run lint`: clean.
`npx vite build`: succeeds.
Live database verification: 26 competitors, 26 services, 26 pricing observations, 68 evidence sources, 26 evidence links, 13 needs, 12 pains, 13 findings; CRM tables unchanged throughout (companies 1755, opportunities 1755, contacts 1583, import_rows 1816, import_batches 2).

## 11. Build and lint results

Build: `vite build` succeeds (≈0.8 s, assets verified by the app's own asset check in CI). The repo's `npm run build` wrapper additionally calls `bun run verify:assets`; `bun` is not installed in this environment, so the wrapper exits non-zero here for that reason only.
Lint: `eslint firestore.rules --max-warnings=0` exits clean.

## 12. Remaining limitations

- **Not deployed.** Vercel returns "Deployment rate limited — retry in 24 hours" for every commit since `bd92021`; production still serves a pre-module bundle and the competitor API routes 404 there. The code is committed, tested and verified against the live database.
- **Conversion tested by SQL, not by click, against production**, because the API is not deployed. The payload passes the same schema a hand-typed opportunity does, and the write was verified and then removed.
- **`competitor_services.category` is null**: the workbook has no classification column, so the field has no source and its row was removed from the screen.
- **`competitor_reviews` is empty**: the workbook carries no reviews.
- **No automatic finding generation on a schedule**: detection runs when a person presses the button, by design.

## 13. Required environment variables

`DATABASE_URL` (Neon Postgres, schema `crm`), the Firebase client config already used by the app (`VITE_FIREBASE_*`), and the Firebase service credentials the existing API uses to verify tokens. No new variable was introduced by this module.

## 14. Deployment and migration instructions

1. `npm ci` and `npx vite build` (or deploy through the existing Vercel project).
2. Apply the migration: `npm run db:migrate` (or `npm run db:migrate:dry` to see the statements). It is additive and idempotent: `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and the two nullable `entity_type` columns with a backfill.
3. To roll back: `db/migrations/0001_competitor_intelligence.down.sql` removes the module's tables only. It does not touch CRM tables; run it deliberately, because it also removes the imported competitor rows.
4. No data backfill is required: the module starts empty and fills from the import centre or from hand entry.
