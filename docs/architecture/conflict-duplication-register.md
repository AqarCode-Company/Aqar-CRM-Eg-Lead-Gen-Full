# Conflict & Duplication Register

**Baseline:** main @ `23d1d6a63ebe9d2968aeb875df3b84b81b19f357`.  
**Status:** Initial investigation register. These are audit questions, not confirmed defects unless marked confirmed.

| ID | Candidate / evidence | Risk | Canonical owner | Recommendation | Status / next evidence |
|---|---|---|---|---|---|
| UBP-001 | `crm.companies` and `crm.competitors` are separate tables; `competitor_company_links` links them | Incorrect consolidation could destroy market/client distinctions | Company + Competitor bounded contexts | Keep separate; verify link semantics and UI use | Confirmed distinction; inspect all callers |
| UBP-002 | `pipeline_stages` and proposed workflow stages may look similar | Reusing pipeline as generic workflow could couple sales to research/solution lifecycles | Pipeline remains sales pipeline; workflow engine is separate | Do not merge concepts; map exact behavior before design | Investigate |
| UBP-003 | `market_needs`, `market_pains`, `competitor_findings`, evidence links overlap in research vocabulary | Duplicate research facts or lost provenance | Existing market intelligence/evidence domain | Reuse where semantics match; define ResearchProject as an organizer, not replacement | Investigate relationship/call graph |
| UBP-004 | Assistant proposal modules vs future Commercial Proposal | Confusing AI-generated internal suggestions with client-facing contractual offers | Assistant proposal vs CommercialProposal | Keep distinct; define explicit conversion boundary | Confirmed semantic distinction; inspect persistence |
| UBP-005 | `src/services/crmService.ts` is a broad client service module; server data logic is concentrated in `api/_lib/db.ts` and handlers | Tight coupling and difficult ownership tracing | Existing service/API boundaries | Do not refactor in Phase 0; map calls and split only with tests | **Investigated 2026-12-20:** every service is imported by at least one feature; no dead service. The duplicate client-side API-token block was removed in favour of the server-owned actions (D-003). Remainder left unchanged. |
| UBP-006 | `db/migrations/0000_base_schema.sql` describes itself as a reconstructed production baseline and notes idempotent skip when companies table exists | Clean replay and partially existing DB behavior may differ; down migration is destructive to crm schema | Migration system | Verify clean replay, partially provisioned DB, rollback and migration ledger behavior in disposable DB | High priority; **blocked** (no PostgreSQL in this environment) |
| UBP-007 | Numerous feature modules and API actions share `api/_lib/db.ts` | Authorization and query ownership can be missed when adding domains | Server DB/action layer | Build action-by-action workspace/auth matrix; avoid generic bypass | High priority; **advanced:** all 124 actions mapped to handlers; generic CRUD tenancy verified; per-handler audit in progress |
| UBP-008 | `src/App.tsx` route map and lazy imports define route surface | Route declarations and actual feature directory may drift | Frontend route registry | Generate route-to-feature inventory and detect unreachable/orphan screens | **Investigated 2026-12-20:** all 20 feature directories are lazily imported and rendered from `App.tsx`; no orphan feature found. |
| UBP-009 | Existing comms, channels, social, jobs and chatbot modules may overlap on outbound messaging | Duplicate send/retry/consent logic or inconsistent audit | Comms/channel policy modules | Trace shared transport, templates, retry, opt-out and audit before adding automation | Investigate |
| UBP-010 | `crm.audit_logs` and domain-specific event/history proposals | Duplicated audit streams or insufficient business event semantics | Audit log for actor/change record; workflow event stream for workflow lifecycle | Define separate purposes and correlation IDs; don't duplicate indiscriminately | Investigate |

## Cleanup decision policy

No item in this register authorizes deletion, table consolidation, renaming, or behavior changes. Each candidate must include:
- exact references and all static/dynamic callers;
- data ownership and tenant boundary;
- migration and historical data impact;
- external integrations and reporting dependencies;
- deterministic backfill and row-count/referential-integrity checks;
- compatibility/deprecation plan;
- automated tests and rollback/forward recovery.

**Safe now:** documentation and inventory only.  
**Approval required:** schema drops/renames, data consolidation, API contract changes, route removals, and changes to authentication/authorization semantics.
