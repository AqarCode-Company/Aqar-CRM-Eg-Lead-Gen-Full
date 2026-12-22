# Audit: the brief against what was built

2026-12-17. Status is منفذ (done) / جزئي (partial) / ناقص (missing) / لا ينطبق (not applicable).
A requirement is only منفذ where something proves it: a file, a test, a commit, a database count.

## Phase 1 — repository audit

| Requirement | Status | Evidence |
| --- | --- | --- |
| Inspect structure, README, docs, package.json, schema, services, API, auth, import, tests, CI | منفذ | Audit produced and sent 08:52; findings drove the plan. Commits `bd92021` onward. |
| Preserve the stack (React/Vite/Express/Vercel/Firebase/Neon/OpenAPI/Tailwind/Vitest) | منفذ | No dependency replaced or added to the stack; module uses the existing client, API adapter and primitives. |
| Do not turn `companies` into competitors or duplicate rows | منفذ | `crm.competitors` created separately; companies 1755 before and after. |

## Phase 2 — source-data audit

| Requirement | Status | Evidence |
| --- | --- | --- |
| Read every worksheet | منفذ | All 8 tabs read (الملخص، المنافسون، الخدمات، احتياجات السوق، الآلام والمشاكل، موقع AqarCode، خطة 14 يوم، المصادر). |
| Document columns, counts, names, duplicates, inconsistent naming, missing fields | منفذ | Audit message 08:52; duplicate names across tabs handled by `matchNamesAcrossTabs` and the review queue. |
| Source-to-database mapping document before implementing the import | جزئي | The mapping lives in `src/lib/competitorImport.ts` (`HEADER_HINTS`, `suggestCompetitorColumnMapping`) and in `docs/domain/competitor-intelligence.md`; there is no standalone mapping document. |
| Preserve source and verification context per record | جزئي | `evidence_sources` + `competitor_evidence_links` exist (68 / 26 rows), but the 26 imported competitors carry no `last_verified_at` and the import does not write a verification date. |

## Phase 3 — product architecture

### 3A competitor profile attributes (the brief lists ~25)

| Attribute | Exists? | Why |
| --- | --- | --- |
| Arabic name, English name, normalized name | منفذ | `competitors.name_ar/name_en/normalized_name` |
| Description | جزئي | stored as `positioning` (the sheet's "نقطة قوته") — not a general description |
| Business sector | ناقص | no column in the workbook |
| Business model | ناقص | not a column; `competitor_type` is the closest and is a different thing |
| Company size | ناقص | no column |
| Headquarters / address | ناقص | no column; only `city` and `country_code` |
| Country / governorate / city / area | جزئي | `city` (free text from "المدينة/البلد") and `country_code`; no governorate or area columns |
| Phone numbers, email addresses | ناقص | no column in the workbook |
| Website | منفذ | `website` |
| Logo | ناقص | no column, no storage path |
| Social media profiles | جزئي | `competitor_digital_presence.social` exists but has 0 rows (no data) |
| Brand name, legal/company name | ناقص | no columns; `display_name` carries the sheet's name string |
| Main services | منفذ | `competitor_services`, 26 rows |
| Target customer segments | جزئي | `competitor_services.target_audience` and `market_presence.customer_segment`; the former is populated, the latter has no rows |
| Market coverage | جزئي | `competitor_services.markets` (imported as empty) and `market_presence` (0 rows) |
| Competitor classification, positioning, status, notes | منفذ | `classification`, `positioning`, `status`, `notes` |
| Created/updated dates | منفذ | `created_at`, `updated_at` |

### 3B services and offerings

| Requirement | Status | Evidence |
| --- | --- | --- |
| Multiple services per competitor, normalized table not JSON | منفذ | `competitor_services`, 26 rows, FK to competitor |
| Name, category, description, audience, delivery, markets, features, differentiators, pricing model, source, verification date | جزئي | All columns exist; `category` is null (no source column) and `verified_at` is null on all 26 |

### 3C market presence

| Requirement | Status | Evidence |
| --- | --- | --- |
| Multiple presence records across country/governorate/city/area/segments | ناقص في البيانات | Table `competitor_market_presence` exists with the columns and FK, **0 rows**. The workbook has no per-market presence sheet. The record screen shows an honest empty state, not a filled table. |

### 3D digital presence and technology intelligence

| Requirement | Status | Evidence |
| --- | --- | --- |
| Website status, booking/inquiry, portal, app, social, integrations | ناقص في البيانات | `competitor_digital_presence` exists, **0 rows**. What the workbook does carry (12 capability columns) landed on `competitor_services.capability_flags`, which is a different table. |
| Tech claims with source URL, date, confidence | ناقص في البيانات | `competitor_tech_claims` exists, **0 rows**; the workbook has no claims sheet. Validation does require a source URL when one is written. |

### 3E pricing intelligence

| Requirement | Status | Evidence |
| --- | --- | --- |
| Structured observations, history preserved, not overwritten | منفذ | `competitor_pricing_observations`, 26 rows, append-only, `raw_text` kept verbatim, `observed_at`, `verification_status`. |
| Package name | ناقص | `package_name` is null on all 26: the workbook names packages only inside price prose, and where it names several at once the text goes to `conditions` instead. |
| Verification status meaningful | جزئي | All 26 rows are `unverified`, which is true but means the field carries no signal yet. |

### 3F reviews

| Requirement | Status | Evidence |
| --- | --- | --- |
| Reviews with platform, rating, themes, complaints; never fabricated | لا ينطبق (data) / منفذ (schema) | `competitor_reviews` exists, **0 rows**: the workbook carries no reviews. The screen shows the tab empty rather than inventing ratings. |

## Phase 4 — relationship with existing CRM

| Requirement | Status | Evidence |
| --- | --- | --- |
| Explicit relationship model, no duplication | منفذ | `competitor_company_links` is the only path between competitors and companies. |
| Relationship type | منفذ | `relationship_type`, default `same_business`, used with `built_website` |
| Notes | منفذ | `notes` column (null on every row so far) |
| Confidence | منفذ | `confidence`, set to `confirmed` when a person records a builder |
| Competitive category | ناقص | no column |
| Market segment | ناقص | no column (would duplicate `market_presence`) |
| Relevant service | ناقص | no column |
| Source | ناقص | no column; evidence links attach to the competitor, not to the relationship |
| Multiple relationships where appropriate | جزئي | Schema allows several rows per competitor, but the UI enforces one builder per company by design (his instruction), so in practice one relationship type is single-valued. |
| Never auto-classify a company as a competitor | منفذ | No rule creates a link; every row is a press. Live count: 0. |

## Phase 5 — database design

| Requirement | Status | Evidence |
| --- | --- | --- |
| Tables needed, adapted to real data | منفذ | 13 tables; `competitor_reviews` deliberately empty; `evidence_sources` renamed to avoid `crm.sources`. |
| PKs, FKs, indexes, workspace isolation, timestamps, soft delete, unique constraints | منفذ | 34 indexes; FKs to workspaces/competitors/companies/evidence; partial unique index on `(workspace_id, normalized_name)`; `is_deleted`/`deleted_at`. |
| Register collections in `api/_lib/db.ts` allowlist | منفذ | 13 collections registered with `scope: 'workspace_id'`. |
| Versioned SQL migrations | منفذ | `db/migrations/0001_competitor_intelligence.sql` + `.down.sql`, `scripts/apply-migrations.mjs`. |
| Document migration and rollback | جزئي | Migration documented in `docs/domain/competitor-intelligence.md` and the final report §14; rollback is one line in the final report, not its own documented procedure. Production itself was migrated by running the DDL directly (reported at the time), not through the runner. |

## Phase 6 — backend & API

| Requirement | Status | Evidence |
| --- | --- | --- |
| Create, update, archive, detail, list, search, filter | منفذ | Service functions + collection API; directory verified on screen. |
| Pagination of results | جزئي | `listCompetitors` caps at 200/500 rows and the directory has no paging control; see Phase 10. |
| Manage services | منفذ | `addCompetitorService` (+ validation). |
| Manage market presence, digital presence, reviews | ناقص | No write functions exist for these three; the tables are reachable only through the generic collection API and nothing in the UI writes them. |
| Manage sources and evidence | جزئي | Evidence is written by the import; there is no UI to add a source by hand. |
| Manage CRM-company relationships | منفذ | Builder link: set, change, remove, from both sides. |
| Validation, auth, workspace isolation, error handling, consistent responses | منفذ | zod schemas, token-derived workspace, `DbApiResult`, module error messages. |
| Audit logging for important changes | جزئي | Written by: create, update, archive, service add, pricing observation, company link/unlink, finding create/review/convert, import. **Not** written by: the production import I ran by SQL (0 competitor rows in `crm.audit_logs`), and there are no writes at all for presence/digital/reviews. |
| Update OpenAPI for all new endpoints | منفذ | Five competitor actions in `api/_lib/openapiSpec.ts`. |

## Phase 7 — import

| Requirement | Status | Evidence |
| --- | --- | --- |
| Upload, header detection, field mapping, preview, validation, row errors, summary, history | منفذ | Import centre: upload/link/paste → map → preview (ready/duplicate/error) → confirm; writes `import_batches` + `import_rows`. |
| Worksheet selection | منفذ | Sheet picker wired to `switchWorkbookSheet` when the workbook has several sheets. |
| Multi-sheet workbook processing (several sheets in one run) | ناقص | One sheet per import; you would run the import twice. |
| Reusable mapping templates | ناقص | `mapping_templates` is not used by the competitor import; the mapping is per-run. |
| Duplicate detection, no merge on similar names, review process | منفذ | Normalised-name skip with the matched name reported; 9 cross-tab variants go to the settings review queue; DB partial unique index. |
| Preserve original source for imported records | جزئي | Source URL kept and linked as evidence; the raw sheet row is not stored. |

## Phase 8 — intelligence engine

| Requirement | Status | Evidence |
| --- | --- | --- |
| Findings only from supporting observations | منفذ | `detectFindings` reads needs, pains and stored capability flags; 13 findings live. |
| Each finding: company, competitor/segment, gap, suggested service, evidence, rationale, confidence, next action, review status | جزئي | Rationale, confidence and review status: منفذ. **Related CRM company, suggested service and suggested next action are null on every finding** — the detector does not choose a company, and it says so rather than guessing. |
| Never create/modify an opportunity automatically | منفذ | Conversion only from an approved finding, on a press. |
| Convert an approved finding into an existing opportunity | منفذ | `createOpportunity` + `converted_opportunity_id`; live test created and removed `opp-convtest-001`. |

## Phase 9 — frontend

| Requirement | Status | Evidence |
| --- | --- | --- |
| Overview with totals, distributions, coverage, gaps, recent observations from real records | جزئي | Totals, status/type distributions, freshness, recent updates: منفذ. By-sector and by-location: ناقص (no sector on competitors, location is free-text city). |
| Directory: search, filters, sorting, pagination, view toggle, quick actions | جزئي | Search, status/type filters, sortable columns, quick actions: منفذ. Pagination and grid view: ناقص. |
| Details with 10 tabs (overview, services, presence, digital, pricing, reviews, intelligence, sources, relationships, activity) | جزئي | Six tabs live (services+pricing, presence, digital+claims, evidence, findings, links). No activity-history tab, no separate overview/pricing/reviews tab. |
| Comparison of two or more | منفذ | Verified on screen against live data. |
| Market intelligence | منفذ | Needs 13, pains 12 rendered with quotes and gaps. |
| Opportunity insights with review and conversion | منفذ | Findings tab with review actions and conversion. |
| Import center | منفذ | Built and verified. |
| Settings for classifications/categories | جزئي | Review queue + import state only; classifications and categories are not configurable. |
| Responsive, loading/empty/error states, dialogs, validation, accessible, RTL/LTR | منفذ | Verified at 1440 and 390, both themes; every screen has the three states; Arabic and English strings in the locale files. |

## Phase 10 — search, filtering, performance

| Requirement | Status | Evidence |
| --- | --- | --- |
| Search Arabic/English/normalised | منفذ | `normalizeArabicText` on both sides. |
| Filter by sector, country, governorate, city, services, website status, segment | جزئي | Only status and type are filters; the rest are not exposed. |
| Server-side pagination; do not fetch everything and filter in the browser | ناقص | `listCompetitors` pulls up to 200 rows and filters search/status/type **in the browser**. Fine at 26, wrong at 2,000. |
| Indexes for common filters | منفذ | Status, type, updated, name, batch indexes. |
| No N+1 | منفذ | Detail runs its queries in one `Promise.all`; compare likewise; the directory is one query. Checked by reading the query paths; no loop issues a query per row. |

## Phase 11 — security and data quality

| Requirement | Status | Evidence |
| --- | --- | --- |
| Firebase token verification, workspace isolation, server-side validation, SQL injection safety | منفذ | `authenticateRequest`, parameterised queries, zod validation. |
| Safe file upload: file size and type restrictions | جزئي | **Corrected after re-reading the code:** size is enforced (25 MB, `MAX_IMPORT_FILE_SIZE_BYTES`) and rows are capped at 50,000. What was missing is the type check — an unknown extension fell through to the xlsx parser and MIME was never inspected. A guard (`assertSpreadsheetFileType`) now rejects a non-spreadsheet extension or MIME, with a test. |
| Import data validation, audit logs | جزئي | Validation and the analyser exist; audit rows are written by the app import but not by the SQL import that populated production. |
| Normalise names, validate URLs, detect duplicates, provenance, verification dates, missing vs unknown | منفذ | Normalised names, URL validation in schemas, duplicate skip, evidence links, tri-state capability cells that keep unknown distinct from no. |
| Never silently replace verified data with lower-quality imports | منفذ | Import skips existing names rather than overwriting. |

## Phase 12 — testing

| Requirement | Status | Evidence |
| --- | --- | --- |
| Database: schema, FKs, isolation, constraints | جزئي | `api/_lib/dbCompetitor.test.ts` (88 assertions) and `dbSecurity.test.ts`; no test runs against a real Postgres in CI. |
| Backend: CRUD, validation, filtering, pagination, import, errors | جزئي | Validation (15), audit (7), analyser (21), findings (5), flow (4) — all pure. CRUD and pagination have no request-level tests. |
| Frontend: list, search, filters, forms, details, comparison, import, RTL, LTR, loading/empty | ناقص | No component or screen tests exist; every screen was verified by rendering and reading the DOM, which is not a test. |
| Integration: the full flow incl. relationships and isolation | جزئي | `competitorFlow.test.ts` covers the legality of each record and the conversion payload; the live flow was exercised by SQL, not by the UI. |
| Do not weaken existing tests | منفذ | 260 pass, 5 skipped; no test removed or loosened. |

## Phase 13 — documentation

| Requirement | Status | Evidence |
| --- | --- | --- |
| Module architecture, data model, migration guide, API docs, import mapping, security notes, testing guide, setup | جزئي | `docs/domain/competitor-intelligence.md`, `docs/reports/competitor-acceptance.md`, `docs/reports/competitor-final-report.md`; API in OpenAPI; no separate testing guide or security note. |
| Database ERD | ناقص | The data model is a table list, not an ERD; no diagram exists. |
| Update the main README with a description of the module | ناقص | `README.md` has no mention of the competitor module. |

## Phase 14 — execution rules

| Requirement | Status | Evidence |
| --- | --- | --- |
| Ten pre-implementation artifacts (audit, architecture, source audit, schema compatibility, ERD, API plan, UI plan, migration plan, testing plan, risks) | جزئي | Delivered as one message + `/tmp/ci/competitor-audit.md` on 08:52, which the parent received; **not committed to the repo**, so they are not artifacts anyone can open. ERD existed only as a sketch. |
| No fake data, no dead buttons, no unclaimed migrations | منفذ | Empty tables stay empty; every button writes; the migration report states what actually ran, including the wrong-database incident. |

## Phase 15 — acceptance

| Requirement | Status | Evidence |
| --- | --- | --- |
| 18 lines | 17 منفذ, 1 جزئي (production build wrapper needs bun) | `docs/reports/competitor-acceptance.md` |
| Deployed and live | ناقص | Vercel build-rate limit; production serves a pre-module bundle. |

## The five gaps that matter, ranked

1. **Nothing is deployed.** He cannot open the module. Closing it: wait out the Vercel limit (the push is already in `main`), or his decision to deploy on another host. Nothing else is blocking.
2. **Directory pagination and filtering are client-side.** The brief forbids it, and at 26 competitors nobody notices, but it is the first thing that breaks as the directory grows. Closing it: a server action with keyset pagination and the same filter predicates the companies list already uses — the pattern exists in `api/db/companies-page.ts` and can be copied.
3. **No frontend tests at all.** The brief lists nine frontend behaviours; none has a test. Every screen was verified by eye and by reading the DOM. Closing it: a testing-library setup (not present today) plus tests for the directory, the record tabs, the comparison and the import preview.
4. **Presence, digital presence, tech claims and reviews have tables and zero rows, and nothing in the UI can write them.** The workbook does not carry that data, so the emptiness is honest, but the module cannot record it by hand either. Closing it: write functions plus a small form per section, and say plainly that the data starts empty.
5. **The import is single-sheet with no saved mapping templates, and the upload has no size or type limit.** Two brief lines fail there. Closing it: reuse `mapping_templates` for the competitor mapping, allow a multi-sheet run, and enforce a size cap and MIME check in `parseSpreadsheetFile`.

Runners-up, worth naming: the Phase 14 artifacts exist only in a message rather than in the repo, and the competitor import still has no saved mapping templates and no multi-sheet run.

**Deliberately not fixed:** audit logging for the scripted import path. That import ran once, by hand,
to populate production; retrofitting audit rows for it would be inventing a history that did not
happen. The in-app import writes its own audit rows and its own batch, and that is the path that
matters from here.

**Corrected in this pass:** the Phase 11 upload row. Size was already enforced at 25 MB with a
50,000-row cap; only the type check was missing, and it now exists (`assertSpreadsheetFileType`).
