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


## 8. Client opportunity analysis and source provenance

The Gharbia research snapshot now has a derived client-opportunity layer in `gharbiaClientOpportunityAnalysis.ts`. It creates one `GharbiaClientOpportunityProfile` for every row in the four sector datasets (430 current rows: 17 accommodation, 153 travel, 145 real estate/contracting, 115 venues/events). The profile is a pre-sales research view; it does not create CRM records, assert that a business lacks an internal system, or replace direct client discovery.

Each profile contains:
- Client identity, sector, niche, locality and current verification status.
- `sourceReferences[]`: the platform/directory name, exact URL when captured (otherwise `null`), source kind, URL scope and parsed checked date. The original source-column text is retained separately as `sourceNotes`.
- `sourceNotes`: the original source-column wording, including platform names and notes that could not be converted into direct links.
- `observedServices[]`: services evidenced by the recorded business niche and explicit notes; these are not claims about unverified internal capabilities.
- `observedDigitalAssets[]`: source pages and public assets found in the snapshot, distinguishing direct business pages from category/search pages and source mentions without URLs.
- `systemsToDiscover[]`: relevant internal systems to ask about, always marked `needs_discovery` until the client confirms the current stack.
- `primaryEvidenceGap`: the first actionable evidence gap for prospecting, not an independently confirmed operational problem.
- `missingSourcePlatforms[]`: relevant presence channels not represented by a direct business-profile link in the current snapshot.
- `evidenceGaps[]`: missing or incomplete facts that need follow-up.
- `opportunities[]`: suggested services with rationale, evidence, priority and confidence.

### Source-link rules

1. Preserve the exact entity URL found in the source data. Do not manufacture a URL from a platform name, business name, Google search query or generic category page.
2. Every source reference names its platform (for example Google Maps, Booking.com, Yellow Pages Egypt, Cybo, Facebook) and retains the original URL.
3. Distinguish `entity_profile`, `category_directory`, `generic_search` and `unknown`. A category directory or generic search result is useful discovery evidence, but it is not a confirmed business profile.
4. If a source name was recorded but its direct page URL was not preserved, keep a named source reference with a null URL, retain the original source text, and schedule source recovery. Do not create a clickable fake reference.
5. If notes mention an official website but no URL was captured, keep the textual mention and flag the missing direct URL separately.
6. Preserve the checked date when it is present in the source text (including Arabic-Indic numerals), then re-open the page before presenting the information as current. The present derived model preserves source URLs and labels from the reviewed snapshot; it does not claim every page was re-opened in this change.

### Opportunity confidence and sales safety

- `observed_gap` means the current public-source snapshot does not contain the relevant asset or contact field. It is a prospecting signal, not proof that the client has no such asset.
- `needs_discovery` means the recommendation depends on internal processes, existing software, operational volume, budget or client goals. Confirm those points in a discovery call before quoting or positioning a replacement.
- Never infer that a hotel has no PMS, POS, accounting, channel manager or CRM merely because these systems are not visible online.
- Never promise improved Google rankings, fabricated reviews, guaranteed bookings or a specific commercial outcome.
- Keep weak ratings tied to their platform and rating scale. Confirm review count, date and platform before making a client-facing claim.

### Niche-specific service catalogue

The derived recommendations start from the actual dataset sector and niche, then add discovery opportunities:

| Sector / niche | Services to assess |
|---|---|
| Hotels and resorts | Website and direct booking, PMS, channel manager, revenue management, guest CRM, housekeeping/maintenance workflows, reputation management |
| Hostels and guest houses | Lightweight booking/bed inventory, guest check-in/out, housekeeping, OTA profile quality, direct enquiry handling |
| Serviced/furnished apartments | Unit availability, stay/lease management, cleaning turnover, maintenance, payment and guest communication |
| Travel agencies | Lead CRM, quotation/follow-up, service catalogue, booking and supplier workflows |
| Visa services | Document checklist, application case tracking, appointment and status notifications |
| Hajj/Umrah | Group and passenger records, documents, hotel/transport itinerary, collections and group communication |
| Ticketing / airline services | Quote, booking, issuance, amendment, cancellation and refund tracking |
| Car rental | Fleet availability, reservations, contracts, handover, maintenance and insurance tracking |
| Developers | Project microsites, unit inventory, availability, reservation and sales CRM |
| Brokers / marketing offices | Property catalogue, listing workflow, lead capture, matching and viewing appointments |
| Property managers | Units, leases, tenants, collections, maintenance and owner reporting |
| Contractors | Project tracking, estimates, procurement, suppliers, site tasks and cost control |
| Wedding / conference halls | Availability calendar, packages, quotations, contracts, deposits and event operations |
| Clubs / beaches | Memberships, day passes, facility reservations, POS and event scheduling |
| Nile boats | Trip schedule, capacity, passenger manifests, packages, catering and collections |

These are service candidates, not claims that a client currently needs or lacks a named system. Tailor the scope to the services the business actually offers.

### Separate Local SEO and directory-presence service

Offer Local SEO / Business Listings Management as a standalone service, not as an assumed add-on to website development. The audit should compare each eligible business against:
- Google Business Profile / Google Maps.
- Bing Places, Apple Business Connect and Waze where the business and market are eligible.
- Relevant sector platforms: Booking.com, Agoda, Expedia, Trip.com and Tripadvisor for accommodation; relevant travel, venue and property directories for their respective niches.
- Relevant Egyptian business directories and official/licensing registries when applicable.

For every channel, store one of: `profile_found`, `profile_missing`, `duplicate_or_conflict`, `not_eligible`, `not_checked`. When found, store the direct business-profile URL. When missing, recommend a listing-creation/claim workflow only after checking eligibility, ownership and duplicates. Do not treat a brand-level page or a category search as the client's own listing.

Google's own guidance says local results are mainly based on relevance, distance and prominence; complete and accurate profile details, photos and review responses help customers assess the business, but rankings cannot be purchased or guaranteed. See [Google's local ranking guidance](https://support.google.com/business/answer/7091) and [Add or claim a Business Profile](https://support.google.com/business/answer/2911778). For accommodation price/availability links, Google documents connectivity partners rather than a guaranteed direct listing path: [Google Hotels connectivity partners](https://developers.google.com/hotels/connectivity-partners/).

### Current implementation boundary

The current code derives structured profiles, observed public-service signals, source provenance and evidence-based recommendations for all 430 rows from the existing reviewed dataset. It does not yet perform fresh, individual web research for every client, store per-platform check dates, or persist source references as normalized CRM evidence records. Those are explicit next-stage data-enrichment tasks. Keep the raw research snapshot as the source of truth until a dedicated evidence schema and review workflow are implemented.
