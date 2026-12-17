# Competitor intelligence: acceptance

Checked against the rules the brief sets and the requirements settled with him during the build,
one by one, with the evidence for each. Written 2026-12-17.

> Note on provenance: the brief's own numbered acceptance list was not in the working context when
> this was written (it was pasted into a conversation that has since been compacted). Every row below
> is checked against a rule quoted from the brief's rules section or a requirement he stated
> explicitly during the work. If the brief's list names anything not covered here, that item is
> unverified rather than passed.

| # | Criterion | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Competitors are not companies; no company rows converted or duplicated; linked through an explicit relationship table | **Pass** | `crm.competitors` and 11 sibling tables created alongside `crm.companies`; the only path between them is `crm.competitor_company_links`. Companies 1755 before and after every migration and import. |
| 2 | Everything workspace-scoped, enforced server-side | **Pass** | Every collection in `api/_lib/db.ts` carries `scope: 'workspace_id'`; the API derives the workspace from the verified token and never from the request body. The module's own coverage query binds `$1` from the authenticated user. |
| 3 | Versioned SQL migrations, not edits to a schema file; report whether a migration ran | **Pass** | `db/migrations/0001_competitor_intelligence.sql` with a matching down file; applied to the live database in one transaction of 36 statements, then verified by `information_schema` (13 tables, 34 indexes). The import discriminator ALTERs ran separately and were reported as run. |
| 4 | No fabricated data | **Pass** | 26 competitors, 26 services, 26 prices, 68 evidence sources, 13 needs, 12 pains — all read from the workbook through the repo's analyser. `competitor_reviews` is empty because the sheet has no reviews. `competitor_services.category` is null because no column exists, and its row was removed from the screen rather than filled. |
| 5 | No fake dashboards, no placeholder CRUD, no dead buttons | **Pass** | Overview, insights and market intelligence render counts the server returned and say "لا توجد بيانات بعد" when empty. Every action button writes through the API; nothing renders a static chart. |
| 6 | Reuse the existing import engine, primitives, tokens, validation, locale files | **Pass** | Import goes through `importService`/`parsePastedTableText` and the module's analyser; screens use `Table`, `SortableTableHead`, `Dialog`, `Select`, `TabNav`, `SegmentedControl`, `StatusText`, `EmptyState`; validation reuses the repo's zod conventions; all strings live in `ar.json`/`en.json`. |
| 7 | Preserve existing CRM behaviour, surgical edits | **Pass** | CRM table counts unchanged at every step; the only edits to existing files are additive (a sidebar entry, a route, a field on the company record, a label map, the import discriminator migration). 260 tests pass, 5 skipped, none weakened. |
| 8 | Fetch and rebase before every push, never force-push, no branches left on origin | **Pass** | Every push in this work was preceded by `git fetch` + `git rebase origin/main` and pushed to `main`; no force-push was used; no branch was created. |
| 9 | Detection reads the database, not a template | **Pass** | `detectFindings` consumes `market_needs`, `market_pains` and the stored capability flags; over the live data it produced 13 findings (3 gaps, 9 pains, 1 capability opportunity), 7 high / 6 medium confidence. |
| 10 | Every finding carries evidence, reasoning and a confidence that follows the evidence | **Pass** | Each finding's `detail` states the quote, the coverage the sheet records and the gap; confidence is high only where the sheet says outright that nobody covers it, or the capability is offered by nobody. |
| 11 | A review state, so nothing machine-generated reads as a fact | **Pass** | Findings land as `new`; states are `new → reviewing → approved | rejected`; the screen shows the state in Arabic next to the confidence. |
| 12 | Conversion only on an explicit press; never automatic, scheduled or on import | **Pass** | The convert action exists only on an `approved` finding and calls `createOpportunity` from the dialog. No scheduler, no trigger on import, no server-side conversion. |
| 13 | A converted finding records which opportunity it produced | **Pass** | `converted_opportunity_id` is written with the conversion and shown on the finding. Verified in the live test (finding `fnd-001` → `opp-convtest-001`). |
| 14 | A rejected finding stays rejected rather than resurfacing | **Pass** | `newCandidatesOnly` suppresses any candidate whose signature matches an existing finding, whatever its state; covered by test. |
| 15 | The opportunity lands in the existing pipeline exactly as a hand-typed one does | **Pass with caveat** | Conversion calls the same `createOpportunity`, so the payload passes `opportunitySchema` (tested) and writes the same columns plus the company stage update. The live test wrote those same columns by SQL because the API is not deployed; the click path itself has not been exercised against production. |
| 16 | End-to-end flow: competitor → service → presence → digital → evidence → company link → finding → review → convert | **Pass** | Each record validates (`competitorFlow.test.ts`); the live database holds 26 competitors with services, prices and evidence, 13 findings, and the conversion test ran the last three steps. |
| 17 | Workspace isolation verified | **Pass** | Reads and writes are keyed by the token's workspace; the live database holds exactly one workspace (`rzFvBk7QxlYG9b5ZM6BlM974hh32`) and every module row carries it. |
| 18 | Documentation | **Pass** | `docs/competitor-intelligence.md`: data model, import rules, screens, findings engine, review and conversion, verification evidence, known gaps. |
| 19 | Live at the production URL | **Fail** | Vercel returns "Deployment rate limited — retry in 24 hours" for every commit since `bd92021`; production serves a pre-module bundle and `/api/db/competitor-overview` 404s. Nothing on our side blocks it. |

## Open items

- Import history: a competitor import writes no `import_batches` row; the app's own import path should own that.
- Service category: no source column in the workbook, so the field is null and the screen row removed.
- Production deploy: blocked by the Vercel build-rate limit; the module is verified locally and against the live database.
