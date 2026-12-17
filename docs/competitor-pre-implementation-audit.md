<!-- Committed verbatim. This is the pre-implementation audit written on 2026-12-17 at 08:52, before
     any code was written, recovered from the working file /tmp/ci/competitor-audit.md and committed
     unchanged. It is the Phase 14 artifact set as it was produced, not a reconstruction. -->

# Competitor Intelligence — Phase 1 and 2 audit

Read-only audit of `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full` at `98a6d0a`, plus the competitor
research workbook. Nothing was written to the repository.

## 1. Source data

Workbook: "AqarCode - خطة السوق والمنافسين", 8 worksheets, readable without extra permissions.

| Worksheet | Data rows | Columns |
|---|---|---|
| المنافسون (competitors) | 26 | 13: #, name, type, city/country, published price, pricing model, delivery time, what is actually included, online payment, who their customer is, strength, weakness, source |
| الخدمات (services matrix) | 26 | 14: competitor + 13 capability columns |
| احتياجات السوق (market needs) | 12 | 6: need, who asks for it, evidence quote, source, who covers it today, the gap |
| الآلام والمشاكل (pains) | 11 | 7: pain, in their words, source, source type, occurrences, what it costs, what AqarCode does about it |
| موقع AqarCode (positioning) | 10 | 3: item, detail, why (evidence) |
| خطة 14 يوم (14-day plan) | 13 | 5: day, goal, work, output, success criterion |
| المصادر (sources) | 46 | 3: url, what it supports, source type |
| الملخص (summary) | 6 | 2: item, detail |

### Findings

- **These are market competitors of AqarCode, not CRM prospects.** The 26 are vendors selling
  hotel-booking sites and PMS/booking SaaS in Egypt; the CRM's `companies` table holds prospect
  hotels. The module must model competitors as their own entity and link to companies only through
  an explicit relationship table.
- **No duplicate competitor rows** under Arabic normalisation, but **9 of 26 names differ between
  the competitors tab and the services tab**: `Younex Solutions`/`Younex`,
  `SITA Egypt (UNO من RateGain)`/`SITA / UNO`, `إيزي سايت (Ezisite)`/`إيزي سايت`,
  `GateIn (جيت إن)`/`GateIn`, `Nazeel (نزيل)`/`Nazeel`, `تحول ديجيتال (Tahwal)`/`تحول ديجيتال`,
  `مؤسسة مارسيليا (mrslia)`/`مارسيليا`, `موعدار (Mawedar)`/`موعدار`,
  `محمد حسني (مطور مستقل)`/`محمد حسني`. Matching needs normalisation plus a review queue.
- **8 of 26 names mix Arabic and Latin script**, 1 is Arabic only. There is no single canonical
  name column; the importer has to build one (Arabic name + Latin name + display fallback).
- **Prices are free text.** Only 13 of 26 rows contain digits, 12 of those are ranges
  ("من 12,000 إلى 26,000 ج.م (250-550 دولار)"), and 12 rows say غير معلن. Parsing must keep the raw
  text and store a range only when it is unambiguous; never invent a midpoint.
- **The services matrix is not boolean.** 40+ distinct cell values: نعم, لا, جزئي, غير معلن, plus
  qualified ones such as "نعم (Paymob/Kashier)", "جزئي (iCal)", "عربون فقط", "عبر مزود العميل".
  Proposed shape: tri-state (`yes|partial|no|unknown`) plus a per-cell note holding the
  parenthetical evidence verbatim.
- **Every competitor row has a source URL, a strength and a weakness.** No empty cells in those
  three columns; delivery time is missing in 11 rows.
- **Evidence quality varies by source type**: 28 competitor pages, 5 news, 5 Reddit posts, 4 job
  posts, and one "غير متاح". Source type and fetch date must travel with every claim.
- The workbook is Arabic only. English fields will be null on import and fall back to Arabic in the
  English UI; nothing gets machine-translated silently.

## 2. Repository audit

Stack as built: React 19 + TypeScript + Vite 8, Tailwind 4, Firebase Auth, Express (`server.ts`)
and Vercel functions (`api/`), PostgreSQL/Neon through `api/_lib/db.ts`, vitest, Bun lockfile, CI
workflow running typecheck, rules lint, tests and build.

- **Data layer.** `api/_lib/db.ts` exposes one generic, Firestore-shaped API (`query`, `get`,
  `count`, `write`, plus purpose-built `board` and `contacts-page`). Every collection must be
  registered in the `COLLECTIONS` allow-list with its table and scope; unknown collections are
  rejected. Table and column names are validated against `information_schema` before any SQL is
  built, values are parameterised, and every statement is scoped by `workspace_id = $1` (or `id`
  for `workspaces`/`users`) taken from the verified Firebase token, never from the request body.
  Writes run in one transaction, up to 500 operations.
- **Schema.** One file, `db/schema.sql`, 354 lines, schema `crm`, 19 tables, every table
  workspace-scoped with `on delete cascade`, text ids, `is_deleted`/`deleted_at` soft delete on the
  entity tables, camelCase JSON ↔ snake_case columns via `toSnake`/`toCamel`. **There is no
  migrations directory and no migration history**: `scripts/apply-schema.mjs` replays the whole
  file with `create ... if not exists`.
- **Service layer.** `src/services/pgClient.ts` reproduces the Firestore call shape
  (`col/doc/query/where/orderBy/limit/startAfter/setDoc/writeBatch/serverTimestamp`) over the HTTP
  API; `crmService.ts` (2,657 lines) holds the domain logic; `importService.ts` (1,242 lines) holds
  the spreadsheet pipeline.
- **Import pipeline.** `parseSpreadsheetFile` (XLSX/CSV, worker-backed), `switchWorkbookSheet`,
  `fetchPublicGoogleSheet` (server proxy at `/api/sheets/fetch`), `parsePastedTableText`,
  `suggestColumnMapping`, `analyzeImportRows` (duplicate detection + resolution), `executeImportBatch`,
  `undoImportBatch`, `listImportBatches`, mapping-template CRUD. Field vocabulary is the
  `CrmImportField` union (company-shaped). `import_batches`/`import_rows` have no entity
  discriminator.
- **Validation.** zod schemas in `src/lib/validation.ts` (client-side), plus server-side
  column allow-listing and type checks in `db.ts`. No zod on the server today.
- **UI.** `src/features/*` per screen, shared primitives in `src/components/ui` (`Table`, `Form`,
  `FormField`, `Dialog`, `Select`, `Tooltip`, `Card`, `TabNav`, `DataWorkspace` pagination), i18n in
  `src/i18n/{ar,en}.json` with namespaces, routes declared in `src/App.tsx` (`ROUTE_PATHS` + lazy
  chunks) and navigation groups in `src/components/layout/AppShell.tsx`.
- **Audit trail.** `src/services/auditService.ts` (`enqueueAuditLog`) + `crm.audit_logs`.
- **OpenAPI.** Hand-written document in `api/_lib/openapiSpec.ts`, served at `/api/v1/openapi.json`.
- **Tests.** `tests/*.test.ts` (core + rules contract), co-located unit tests in `src/lib`,
  `src/components/ui`, `api/_lib`. 97 tests, no DOM environment, no testing-library.

## 3. Proposed ERD

All tables in schema `crm`, all with `workspace_id`, `created_at`, `updated_at`, text ids.

```
competitors ──┬── competitor_services            (1:n)
              ├── competitor_market_presence     (1:n)
              ├── competitor_digital_presence    (1:1 per observation)
              ├── competitor_tech_claims         (1:n, evidence + confidence)
              ├── competitor_pricing_observations(1:n, append-only history)
              ├── competitor_reviews             (1:n)
              ├── competitor_company_links       (n:m → companies)
              └── competitor_findings            (n:1, intelligence output)

sources (evidence) ── competitor_evidence_links (n:m → any of the above)

market_needs (1:n) ── market_pains? (independent) ── findings
```

- `competitors`: `name_ar`, `name_en`, `display_name`, `normalized_name`, `competitor_type`
  (agency|saas_local|saas_foreign|freelancer|reseller|other), `classification`
  (direct|indirect|substitute), `positioning`, `status` (active|watch|archived), `city`,
  `country_code`, `website`, `notes`, `last_verified_at`, `search_text`, `search_tokens`,
  `import_batch_id`, `is_deleted`, `deleted_at`.
  Unique: `(workspace_id, normalized_name)` where not deleted.
- `competitor_services`: `competitor_id`, `name_ar`, `name_en`, `category`, `description`,
  `target_audience`, `delivery_model`, `markets text[]`, `features jsonb`, `differentiators`,
  `pricing_model`, `capability_flags jsonb` (the 13 matrix columns as tri-state + note), `source_url`,
  `verified_at`, `sort_order`.
- `competitor_market_presence`: `competitor_id`, `country_id`, `governorate_id`, `city_id`,
  `area_id`, `business_segment`, `property_category`, `customer_segment`, `source_url`,
  `observed_at`.
- `competitor_digital_presence`: `competitor_id`, `website_status`, `has_booking_engine`,
  `online_payment`, `partial_payment`, `guest_portal`, `mobile_app`, `channel_manager`,
  `social jsonb`, `seo_notes`, `mobile_notes`, `booking_flow_notes`, `observed_at`.
- `competitor_tech_claims`: `competitor_id`, `claim`, `category`, `source_url`, `observed_at`,
  `confidence` (low|medium|high) — never a bare "uses X" without a source.
- `competitor_pricing_observations`: `competitor_id`, `service_id`, `pricing_model`, `package_name`,
  `amount_min`, `amount_max`, `currency`, `billing_period`, `conditions`, `raw_text`, `source_url`,
  `observed_at`, `verification_status` (unverified|verified|stale). Append-only.
- `competitor_reviews`: `competitor_id`, `platform`, `rating numeric(2,1)`, `review_count`,
  `review_date`, `review_url`, `positive_themes text[]`, `negative_themes text[]`,
  `pain_points text[]`, `notes`, `observed_at`.
- `sources`: `url`, `title`, `source_type`, `publisher`, `fetched_at`, `notes`.
  `competitor_evidence_links`: `source_id`, `entity_type`, `entity_id`.
- `competitor_company_links`: `competitor_id`, `company_id`, `relationship_type`
  (same_business|partner|reseller|former_client|other), `notes`, `confidence`.
  Unique `(workspace_id, competitor_id, company_id)`.
- `market_needs`: `need`, `requested_by`, `evidence_quote`, `source_id`, `covered_by`,
  `gap`, `severity`, `status`.
- `market_pains`: `pain`, `quote`, `source_id`, `source_type`, `occurrences`, `cost_impact`,
  `our_answer`.
- `competitor_findings`: `kind` (gap|pain|positioning|opportunity), `title`, `detail`,
  `competitor_id`, `company_id`, `suggested_service`, `evidence_source_ids text[]`, `confidence`,
  `status` (new|reviewing|approved|rejected|converted), `converted_opportunity_id`, `reviewed_at`.

Nothing in `companies`, `contacts`, `opportunities`, `activities` changes shape. The only existing
table touched is `import_batches`/`import_rows`: add `entity_type text not null default 'company'`
so competitor imports reuse the pipeline and its history.

## 4. API plan

1. Register the new collections in `COLLECTIONS` in `api/_lib/db.ts` (scope `workspace_id`), which
   gives CRUD, filtering, ordering, cursors and counts through the existing endpoints.
2. New purpose-built read endpoints, following `board`/`contacts-page`:
   `competitor-overview` (counts by sector/location/status, freshness, gap counts),
   `competitor-detail` (one competitor with children in one round trip),
   `competitor-compare` (2-4 ids, field-by-field with explicit "missing" markers),
   `market-insights` (needs, pains, findings with coverage).
3. Mount each in both adapters: the `server.ts` action loop and a file per action under `api/db/`.
4. Validation: new `src/lib/competitorValidation.ts` zod schemas, used by forms and by the write
   path before it reaches `db.ts`.
5. Audit logging through `enqueueAuditLog` on create, update, archive, import and convert.
6. OpenAPI: add the new paths and the new collection names to `api/_lib/openapiSpec.ts`.
7. No client-supplied workspace ids anywhere; every read and write stays scoped by the verified
   token, as today.

## 5. Import plan

Reuse `parseSpreadsheetFile`, `switchWorkbookSheet`, `fetchPublicGoogleSheet`, `parsePastedTableText`
unchanged. Add a competitor field vocabulary and analyser:

- `CompetitorImportField`: nameAr, nameEn, competitorType, classification, city, website,
  priceRaw, pricingModel, deliveryTime, includedFeatures, onlinePayment, customerSegment,
  strength, weakness, sourceUrl, notes.
- A second mapping for the services matrix (one row per competitor, 13 capability columns) that
  writes `capability_flags` + notes.
- Duplicate detection on normalised name and website domain, with a review queue for the 9 known
  cross-tab name variants; never auto-merge.
- Preview, row-level errors, conflict report, batch history and undo through the existing
  `import_batches`/`import_rows` tables with `entity_type = 'competitor'`.
- The workbook's other tabs (needs, pains, sources, positioning, plan) are seeded as intelligence
  records through the same analyser, not typed by hand.

## 6. UI plan

New navigation group (intelligence) and routes, each a lazy chunk like the existing screens:

1. `/competitors` overview: counts by sector/location/status, coverage, freshness, gaps, recent
   observations — all from real rows, empty states everywhere.
2. `/competitors/directory` (or the overview's second tab): search, filters, sorting, pagination
   through the `Table` primitive.
3. `/competitors/:id` detail with tabs: overview, services, market presence, digital presence,
   pricing history, reviews, intelligence, sources and evidence, CRM links, activity.
4. `/competitors/compare`: 2-4 selection, field-by-field, missing data shown as missing.
5. `/market-intelligence`: needs, pains, coverage, gaps, freshness.
6. `/insights`: findings queue with review and an explicit "convert to CRM opportunity" action.
7. Import center: a competitor tab inside the existing imports screen.
8. Settings: classifications and capability vocabulary.

All strings through `src/i18n/{ar,en}.json` (new `competitors` namespace), RTL by logical
utilities, forms through `Form`/`FormField`, tables through `Table`, dialogs through `Dialog`.

## 7. Migration plan

- Introduce `db/migrations/` with `0001_competitor_intelligence.sql` and a `crm.schema_migrations`
  ledger; add `scripts/apply-migrations.mjs` (idempotent, records applied versions).
- Keep `db/schema.sql` as the fresh-install baseline and add the new tables there too, so a clean
  database and a migrated one end up identical.
- Ship `0001_competitor_intelligence.down.sql` documenting the rollback; it is not run
  automatically.
- The migration only creates tables and indexes plus the two `entity_type` columns with defaults;
  no existing row is rewritten and no existing column changes type.
- Report the actual result of running it. Without `DATABASE_URL` it cannot run from here, so the
  report will say "not applied" and name the command he can run.

## 8. Testing plan

- Unit: zod schemas, name normalisation and duplicate matching, price parsing (ranges, "غير معلن",
  currencies), capability tri-state mapping, finding derivation from gaps/pains.
- API: workspace isolation tests against a fake pool (the existing `dbCursor.test.ts` /
  `apiHandlers.test.ts` pattern), including a cross-workspace read and write attempt per new
  endpoint.
- Import: analyser tests over a fixture slice of the real workbook (a handful of rows per tab).
- Guard tests: every new i18n key present in both locales, no raw `<table>`, no hardcoded
  directional utilities, no unlabelled form control.
- Screen verification in the local stub render at 1440 and 390, both themes, before each merge.

## 9. Risks and open questions

1. **`DATABASE_URL` is not available here.** I cannot apply the migration or verify against the
   real database, and I will not claim otherwise. Either give me the connection string (server-side
   only) or run `node scripts/apply-migrations.mjs` yourself when I hand over the SQL.
2. **Adding `entity_type` to `import_batches`/`import_rows`** touches existing tables. It is a
   defaulted, non-destructive column, but it is still a change to shared tables: confirm.
3. **English content**: the workbook is Arabic only. Proposed: import Arabic as canonical, leave
   English null, fall back to Arabic in the English UI. Confirm you do not want translated copy.
4. **The 9 cross-tab name variants** need one decision: normalise automatically (safe, with a
   review queue) or hold those 9 for manual matching.
5. **Pricing**: 12 of 26 rows are "غير معلن". Confirm that an empty price is displayed as
   "غير معلن" rather than omitted.
6. **Reviews tab**: the workbook has no per-competitor review data, only pain quotes with sources.
   I will leave `competitor_reviews` empty rather than fabricate rows, and show an empty state.
7. **Scope of the first implementation pass**: the brief lists 8 screens. I propose shipping in the
   order directory → detail → overview → import → compare → market intelligence → insights →
   settings, each merged only when verified.
