# Domain Ownership Matrix

**Baseline:** main @ `23d1d6a63ebe9d2968aeb875df3b84b81b19f357`; re-verified against the repository snapshot on 2026-12-20.  
**Status:** Evidence-backed mapping. The frontend route-to-service ownership is now verified (every feature under `src/features` is lazily imported and rendered from `src/App.tsx`, and every service has an importer). Per-action handler mapping is complete in the [API Action Catalogue](../architecture/api-action-catalogue-and-authorization.md); per-handler authorization evidence remains open. The table-level registry is the [Canonical Entity Registry](../domain/canonical-entity-registry.md).

| Domain / concept | Verified canonical storage | Existing API/service evidence | Frontend surface | Direction |
|---|---|---|---|---|
| Workspace / tenancy | `crm.workspaces` | `api/_lib/db.ts`, token auth and DB handlers | Authenticated app shell | Reuse; enforce in every new domain |
| Sector taxonomy | `crm.sectors` | Reference data and `createSector` in `crmService.ts` | Settings/reference data; used by companies and opportunities | Reuse; no second industry taxonomy |
| Company / organization | `crm.companies` | Company CRUD in `crmService.ts` | `/companies`, company detail | Reuse for prospect/client organization; distinguish lifecycle role with explicit attributes/relations if required |
| Contact | `crm.contacts` | Contact CRUD in `crmService.ts` | `/contacts` and company detail | Reuse |
| Opportunity | `crm.opportunities` | Opportunity listing/create/stage transition in `crmService.ts` | `/opportunities` | Reuse; do not equate with Idea |
| Pipeline stage | `crm.pipeline_stages` | Reference data and stage operations | Opportunity/CRM pipeline | Reuse for sales pipeline; do not assume it is a workflow engine |
| Activity / follow-up | `crm.activities` | Activity and follow-up operations | Activities/follow-ups | Reuse for engagement timeline |
| Competitor | `crm.competitors` | Competitor intelligence migration; dedicated feature | Competitors and market intelligence | Keep distinct from Company |
| Competitor services/pricing/presence/reviews | `crm.competitor_*` tables | Migration 0001 | Competitor detail/insights | Reuse and extend only with proven gap |
| Evidence source | `crm.evidence_sources` | Migration 0001 | Market intelligence / competitor evidence | Canonical evidence source |
| Evidence associations | `crm.competitor_evidence_links` and other verified link structures | Migration 0001 | Competitor evidence | Reuse provenance; audit entity types before generalizing |
| Market need / pain | `crm.market_needs`, `crm.market_pains` | Migration 0001 | Market intelligence | Reuse for problem validation if semantics fit |
| Competitor finding | `crm.competitor_findings` | Migration 0001 | Competitor insights | Keep as findings; do not overload as generic research project |
| Campaign / ICP | Migration 0007 / 0009 | `api/_lib/campaigns.ts`, feature routes | Campaigns | Reuse; verify schema and relations before expanding |
| Communications / templates | Migration 0008 and later channel migrations | `api/_lib/comms.ts`, `messageTemplates.ts`, channel modules | Channels / social / comms | Reuse; keep outbound consent and audit rules |
| Assistant proposals | Assistant modules and proposal-apply services | `assistant.ts`, `proposalApply.ts` | Assistant | Keep distinct from client-facing Commercial Proposal |
| Ideas | No canonical table verified | Not verified | Not verified | New domain candidate after Phase 0 |
| Research projects | No canonical table verified | Not verified | Market intelligence exists but not a project lifecycle | New domain candidate after Phase 0 |
| Solutions | No canonical table verified | Not verified | Not verified | New domain candidate after Phase 0 |
| Commercial proposals | No dedicated canonical entity verified | Assistant proposal exists but is not equivalent | Not verified | New domain candidate after semantic/API audit |
| Workflow engine | PR #190 adds `workflow_*` tables in migration 0036 and a versioned runtime API | Explicit authenticated workflow actions in `api/_lib/workflows.ts` | No workflow designer UI yet | Keep separate from sales pipeline; workflow-to-domain subject bindings remain deferred |
| Client success / support case | No dedicated canonical entity verified | Activities/comms may cover part of lifecycle | Activities, channels | Investigate gap; do not create duplicate client or support tables prematurely |

## Ownership rules

1. Company is the canonical organization record. A client is a business relationship/role, not automatically a separate Company-like entity.
2. Competitor is a distinct market-intelligence concept; `competitor_company_links` is an explicit relationship, not evidence that the two entities are interchangeable.
3. Idea, Opportunity, ResearchProject, Solution, and CommercialProposal have different business semantics and lifecycle boundaries.
4. Pipeline stage is a sales-process concept. A workflow engine must separately own reusable template versions and runtime execution.
5. Evidence source owns provenance. Findings, needs, pains, and future research conclusions should reference evidence rather than copy untraceable claims.
6. Workspace scoping is necessary but may not be sufficient for confidential client-specific research.

## Required completion before implementation

Trace each row to exact table definitions, API action names, server authorization checks, service callers, route components, tests, and migration history. Replace every “not verified” with either a proven owner or a documented gap.
