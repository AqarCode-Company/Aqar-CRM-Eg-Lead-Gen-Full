# Gharbia lead data governance

**Scope:** Gharbia governorate, four sectors, ten administrative units, 220 coverage cells.
**Status:** Operational workflow definition; no automatic two-way sync is implemented.

## 1. Role of each system

| System | Responsibility | Must not be treated as |
|---|---|---|
| Google Sheets | Day-to-day discovery, field verification, reviewer notes, source/date updates and candidate queues | An automatically synchronized CRM database |
| GitHub | Reviewed, versioned snapshots of datasets, coverage matrices, schema/rules, tests and change history | The live sales pipeline |
| AqarCode CRM | Operational company/contact records, deduplication decisions, opportunities, activities, follow-ups and import-batch audit | The only evidence store for research claims |

The workflow is intentionally **staged and reviewable**, not bidirectional. The current Google Sheets connector fetches a public sheet into the import preview; it does not write CRM edits back to Sheets. GitHub changes are made through reviewed PRs. A manual reconciliation/export step is required when CRM-side sales details need to be reflected in the research sheet.

## 2. Update flow

1. **Discover and stage in Google Sheets.** Keep one row per real-world establishment/branch. Capture the source URL, source type, checked date, administrative unit, locality/district, category, contact details, and evidence notes.
2. **Validate before promotion.** Check the source is still live, phone/mobile is published, map coordinates are within the intended Gharbia area, and the establishment is not a duplicate or an accommodation-only record placed in another sector.
3. **Publish the reviewed snapshot to GitHub.** Update the existing sector dataset and its coverage matrix in the related PR. Keep the matching JSON snapshot synchronized when one exists. Do not create a parallel dataset or PR when an existing one can be continued.
4. **Import to CRM.** Load the approved public Google Sheet or versioned dataset through Imports. Review auto-mapping, geography, invalid rows, duplicate matches and warnings before execution.
5. **Reconcile the result.** Record the import batch, created/updated/skipped/error counts, and unresolved duplicate decisions. Compare the resulting CRM company list with the sheet before marking the batch accepted.
6. **Reflect operational changes.** CRM owns sales-stage, opportunity, contact and follow-up activity. If a sales correction changes research evidence (for example, a confirmed phone or branch address), send it back to the sheet for source review, then publish a reviewed GitHub snapshot.

## 3. Verification contract

- **verified:** a named establishment with a published phone/mobile and a specific live Maps place page or a named booking/recognized directory/official registry listing with source evidence. A generic Google Maps home/search URL does not qualify. A rating is optional and is not proof of existence.
- **candidate:** a trace exists, but the contact, location, branch identity or source evidence is incomplete or contradictory. Candidate rows do not close coverage cells.
- **dated zero:** a cell may close as zero only after a dated search has covered the named local units/villages and relevant source routes; candidate-only cells remain open.
- **out-of-area map pin:** keep as candidate until a Gharbia branch is independently evidenced. Do not accept a matching brand name as proof of a local branch.
- **shared phone:** a phone shared by differently named businesses is a review signal, not proof that the businesses are the same company. Choose `insert_new` only after confirming distinct establishments; otherwise update the matched company.
- The current Gharbia review found shared numbers across Grand Babilon/Dimora, Villa Almasa/Porto Diamond, and two El-Safty contractor names. Eleven real-estate rows with generic Google Maps home/search URLs were demoted to candidate; the Markaz El-Santa / Contractors cell remains open until specific place pages or named directory listings are found. Follow-up source checks verified Rural Guest House, Tanta University Conference Center and Crystal Palace (reassigned from Tanta to Markaz El-Mahalla), closing three additional coverage cells. Keep these as review cases; do not merge by phone alone. Repeated travel brand names in different units are retained as separate branches where their place IDs and branch evidence differ.

## 4. Gharbia coverage baseline

The current reviewed snapshot contains 430 dataset rows (after removing two accommodation-only candidates from venues and merging the duplicate Anwar Al Madina travel records):

| Sector | Rows | Verified | Candidate | Coverage |
|---|---:|---:|---:|---:|
| Accommodation | 17 | 9 | 8 | 60/60 |
| Travel and tourism | 153 | 124 | 29 | 58/60 |
| Real estate and contracting | 145 | 89 | 56 | 48/50 |
| Venues and events | 115 | 98 | 17 | 50/50 |
| **Total** | **430** | **320** | **110** | **216/220** |

The master matrix currently has 77 cells closed by verified rows, 139 closed by dated zero, and 4 open. These are **coverage cells**, not CRM import counts.

## 5. CRM sector alignment

- The CRM now has a dedicated `venues_events` sector (Arabic: الوجهات والفعاليات; English: Venues & Events) alongside hotels, travel and real estate.
- Gharbia, Cairo and Menoufia venue presets select this sector instead of clearing the sector or inheriting the previous preset's sector.
- Seed version 3 adds the sector and its standard pipeline stages to existing workspaces through the normal idempotent reference seeding path; it does not require a production SQL migration.

## 6. CRM import behaviour and guardrails

- Google Sheets import is currently a one-way fetch into preview. It does not create a continuous two-way sync.
- Import history is stored in workspace import batches and rows. Import execution uses bounded chunks and supports undo.
- The importer deduplicates by normalized company name and phone/contact phone. A phone-only match to a differently named company now raises a warning; review shared numbers before skipping or inserting a separate company.
- Multiple mapped locality columns (for example, markaz/unit plus district/area) are combined before the existing workspace-safe location inference runs.
- A Google Maps URL supplied in a website/source-link column or embedded in a website-status cell is not a company's website. The importer clears it from the website field and preserves it as source evidence in notes when the source label does not already contain the URL.
- Verification status and source metadata are currently retained in import notes; there is not yet a dedicated structured evidence record with independent `sourceUrl`, `checkedAt`, `nextReviewAt` and reviewer fields.
- Never run a bulk import against production until preview mapping, location resolution, duplicate decisions, batch audit and undo readiness have been reviewed.

## 7. Required checks before each PR

- Search open and closed Issues/PRs for the same sector, dataset, defect or import workflow.
- Continue an existing open PR; reopen a closed unmerged PR only if GitHub allows it and the branch is still the right implementation.
- Never try to reopen a merged PR. Link a necessary follow-up to the merged PR and its owning issue.
- Update the data file, corresponding coverage file, and any matching JSON snapshot together.
- Recompute row counts, verification counts, coverage-cell counts and cross-sector duplicates.
- Add or update regression tests for every changed rule.
- State exact-head CI and deployment evidence. A Vercel rate-limit status is not a successful preview deployment.
