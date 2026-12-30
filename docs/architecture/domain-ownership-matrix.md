# Domain and Business-Application Ownership Matrix

**Baseline:** `main` at `2c77acb` (2026-12-20), rechecked on 2026-12-27 against the applications, the DB handlers and the migrations.

**Status:** Current implementation ownership is separated from the proposed seven-app destination. Each existing user-facing business feature has exactly one target application. Platform-only surfaces are explicitly assigned to shared platform packages, not an eighth business app. Per-handler authorization evidence remains maintained in the [API Action Catalogue](../architecture/api-action-catalogue-and-authorization.md) and security matrix. The table-level registry is the [Canonical Entity Registry](../domain/canonical-entity-registry.md).

**Governing plan:** [General Plan](general-plan.md) states the target business responsibility and capabilities of all seven applications. This matrix records what each application owns today and what it is the target owner of; where a capability in the plan has no implementation, the matrix marks it target state and the plan's rule applies: do not report proposed functionality as implemented.

| Domain / concept | Verified canonical storage | Existing API/service evidence | Frontend surface | Direction |
|---|---|---|---|---|
| Workspace / tenancy | `crm.workspaces` | `api/_lib/db.ts`, token auth and DB handlers | Authenticated app shell | Reuse; enforce in every new domain |
| Market tree (business, niche, type) | `crm.sectors`, `level` and `parent_id` | Reference data and `createSector` in `crmService.ts` | Settings/reference data; companies, opportunities and stages point at a type | Reuse; no second industry taxonomy |
| Place tree (country, direction, governorate, city or markaz, village or block) | `crm.countries`, `crm.regions`; the direction is a column of a governorate | Reference data and `createRegion` in `crmService.ts` | Settings/reference data; used by companies and competitor presence | Reuse; no second place list |
| Company / organization | `crm.companies` | Company CRUD in `crmService.ts` | `/companies`, company detail | Reuse for prospect/client organization; distinguish lifecycle role with explicit attributes/relations if required |
| Contact | `crm.contacts` | Contact CRUD in `crmService.ts` | `/contacts` and company detail | Reuse |
| Opportunity | `crm.opportunities` | Opportunity listing/create/stage transition in `crmService.ts` | `/opportunities` | Reuse; do not equate with Idea |
| Pipeline stage | `crm.pipeline_stages` | Reference data and stage operations | Opportunity/CRM pipeline | Reuse for sales pipeline; do not assume it is a workflow engine |
| Activity / follow-up | `crm.activities` | Activity and follow-up operations | Activities/follow-ups | Reuse for engagement timeline |
| Competitor | `crm.competitors` | Competitor intelligence migration; dedicated feature | Competitors and market intelligence | Keep distinct from Company |
| Competitor services/pricing/presence/reviews | `crm.competitor_*` tables | Migration 0001 | Competitor detail/insights | Reuse and extend only with proven gap |
| Evidence source | `crm.evidence_sources` | Migration 0001 | Market intelligence / competitor evidence | Canonical evidence source |
| Evidence associations | `crm.competitor_evidence_links` and other verified link structures | Migration 0001 | Competitor evidence | Reuse provenance; audit entity types before generalizing |
| Market need / pain | `crm.market_needs`, `crm.market_pains`; the pain found at one client in `crm.company_pains` | Migration 0001; market, system and size in 0061 | Market intelligence | Reuse for problem validation if semantics fit |
| Market system | `crm.market_systems` | Migration 0061; the API and the screen follow in their own change | None yet | One row joins a market to its pains, needs, dated changes and the service of ours that solves them; competitor coverage is counted from `competitor_services`, never stored |
| Market update | `crm.market_updates` | Migration 0061 | None yet | A dated change in a market, cited to `crm.evidence_sources` |
| Market price package | `crm.price_packages` | Migration 0062; the API and the screens follow in their own change | Commercial Hub | A bundle of a published plan and add-ons sold in one market for one price, with a floor it is never sold below |
| Market price offer | `crm.price_promotions` | Migration 0062; the API and the screens follow in their own change | Commercial Hub | A dated offer, a percentage or an amount, for a market or a package; a proposal records the package and the offer it was priced with |
| Competitor market | `crm.competitor_markets` | Migration 0063; the API and the screens follow in their own change | Market Research | Which markets a competitor works in, so the competitor screens follow the market in the header as they follow the place |
| Competitor finding | `crm.competitor_findings` | Migration 0001 | Competitor insights | Keep as findings; do not overload as generic research project |
| Campaign / ICP | Migration 0007 / 0009 | `api/_lib/campaigns.ts`, feature routes | Campaigns | Reuse; verify schema and relations before expanding |
| Communications / templates | Migration 0008 and later channel migrations | `api/_lib/comms.ts`, `messageTemplates.ts`, channel modules | Channels / social / comms | Reuse; keep outbound consent and audit rules |
| Assistant proposals | Assistant modules and proposal-apply services | `assistant.ts`, `proposalApply.ts` | Assistant | Keep distinct from client-facing Commercial Proposal |
| Idea | `crm.ideas` (migration `0034_ideas.sql`), with workspace-qualified sector and company relations | `ideaService.ts`; `api/_lib/ideas.ts`; actions `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` | `/ideas` (`IdeasView`) | Venture Studio; preserve distinct lifecycle from Company and Opportunity |
| Research projects | `crm.research_projects`, `research_items`, `research_findings`, `research_finding_sources`, `research_validations` | Migration 0053; market and place in 0059 | `/research` in Market Research, through the `research-*` actions | Findings cite `crm.evidence_sources`; competitor findings stay their own record |
| Solutions | No canonical table verified | Not verified | Not verified | New domain candidate after Phase 0 |
| Commercial proposals | `crm.commercial_proposals` (`0042`), `commercial_proposal_links` and `commercial_proposal_templates` (`0055`), `commercial_catalog_entries` (`0050`, extended `0082`), `commercial_proposal_catalog_lines` (`0082`) | `api/_lib/commercialProposals.ts`, `commercialCatalog.ts`, `commercialProposalLinks.ts`, `commercialTemplates.ts`; `commercial-proposal*` and `commercial-template*` actions, and the public `proposal-link-open/decide` | `/proposals` and the client's `/offer` in commercial-hub | Owns native workspace catalog entries and priced proposals, with a separate website-price path. See [Commercial Proposal](../domain/commercial-proposal.md) |
| Workflow engine | `crm.workflow_*` tables in migration `0036_workflow_foundation.sql` | Explicit authenticated workflow actions in `api/_lib/workflows.ts` | No workflow designer UI or current React caller | Shared Platform orchestration; keep separate from sales pipeline and defer domain subject bindings |
| Client success / support case | No dedicated canonical entity verified | Activities/comms may cover part of lifecycle | Activities, channels | Investigate gap; do not create duplicate client or support tables prematurely |

## Seven-app destination ownership

The entries below are target boundaries inferred from implemented responsibilities, not an approved redesign. This table assigns each feature its single owner.

| Target business application | Existing owned feature(s) and route(s) | Canonical data / responsibility evidence | Status |
|---|---|---|---|
| **Venture Studio** | Ideas — `/ideas` | `crm.ideas`; `ideaService.ts` and `api/_lib/ideas.ts`; Ideas may reference Company and Sector and convert to an Opportunity | Existing feature; no duplicate Idea entity |
| **Market Research** | Competitor and intelligence workspace — `/competitors`, `/competitors/:id` (directory, overview, import, compare, intelligence, insights, settings) | `crm.competitors`, `competitor_*`, `evidence_sources`, `market_needs`, `market_pains`, `competitor_findings`; source modules under `api/_lib/` | Existing feature; ResearchProject lifecycle is not implemented |
| **Solution Studio** | `/briefs`, `/solutions` — solution briefs, requirements, features, scope, feasibility, risk assessment and the delivery blueprint | `crm.solution_briefs`, `crm.solution_requirements`, `crm.solution_risks` (0040), `crm.solution_features`, `crm.solution_blueprints`, `crm.solution_blueprint_steps` (0047), the market system a brief builds (`system_id`, 0063); workspace-scoped solution handlers | Briefs, features and the delivery blueprint are owned here. The blueprint is the pre-handover plan and names the delivery project it became; the project, its milestones and its deliverables stay with Delivery & Success on 0041. Existing Ideas and market findings retain their owners. Version history, alternatives and approvals remain separate capabilities. |
| **Commercial Hub** | Websites, quote/pricing and `/proposals` | Website price catalogue and workspace-scoped commercial proposal lifecycle (`crm.commercial_proposals`, 0042) | Commercial owns priced client offers, revisions and partner settlements (`crm.partner_settlements`, 0073). Assistant proposals and website price lists retain their separate ownership. |
| **CRM & Sales** | Dashboard `/`; Prospects `/prospects`; Companies `/companies` and `/companies/:id`; Contacts `/contacts`; Opportunities `/opportunities`; Activities `/activities`; Follow-ups `/follow-ups`; Quick Add shell dialog | `crm.companies`, `contacts`, `opportunities`, `pipeline_stages`, `activities`, plus CRM reference data, attachments, communications context, and reminder summaries | Existing CRM capabilities; canonical owner for sales/account records |
| **Delivery & Success** | `/projects` — sales handover, onboarding, delivery projects, milestones and deliverables | Workspace-scoped delivery handlers and `crm.delivery_projects`, `crm.delivery_milestones`, `crm.delivery_deliverables` (0041), `crm.delivery_project_costs` (0072) | Delivery owns the project chain. Existing activities and jobs retain their owners. Support cases, renewal and expansion remain unmodelled. |
| **Growth & Operations** | Imports `/imports`; Assistant `/assistant`; Campaigns `/campaigns`; Jobs `/jobs`; Social `/social`; Channels `/channels`; Matching `/matching`; Reports `/reports`; Settings `/settings`; public legal/data-deletion pages | Import batches/mappings, assistant settings/proposals/evaluations, campaigns/ICP, job execution, social/chatbot/templates, channel feeds, work matching, audit/reporting, workspace/admin settings | Existing operational and acquisition features; ownership is at feature level, with provider runtimes shared by Platform |

## Shared Platform packages (not an app)

These capabilities support one or more business applications and do not receive a business-app route owner:

| Platform capability | Existing implementation evidence | Proposed package responsibility |
|---|---|---|
| Identity and tenant context | `packages/auth/src/session.tsx`; `api/_lib/tokenAuth.ts`; `api/_lib/db.ts` | Firebase session UI, verified server identity, workspace context, and auth errors |
| API client and contracts | `packages/api-client/src/index.ts`; `/api/db/:action`; `api/_lib/dbActions.ts`; OpenAPI generator | Authenticated transport, action/DTO contracts, errors, cancellation, and API version compatibility |
| App shell and navigation | `packages/ui/src/shell/` | Shared shell, route links, command palette, global notifications, and cross-route widget mounting |
| Design system and accessibility | `packages/ui/src/`, `packages/design-tokens/`, the `/style` reference route in crm-sales | UI primitives, tokens, form controls, keyboard/focus patterns, responsive and RTL/LTR foundations |
| Locale and direction | `packages/i18n/src/index.tsx`, `ar.json`, `en.json` | Arabic/English message loading, locale persistence, document language and text direction |
| Import plumbing | `apps/growth-operations/features/imports/importService.ts`, `competitorImportService.ts`; shared import handlers | File/sheet parsing, mapping and batch mechanics shared by Growth & Operations' `/imports` route and Market Research's competitor import; each feature keeps its own user journey and data owner |
| Assistant provider/runtime adapters | `assistantService.ts`, `api/_lib/assistant.ts`, `providers.ts` | Provider selection, secret handling and server generation mechanics; Assistant user experience remains owned by Growth & Operations |
| Server integration adapters | `api/_lib/*`; Express `server.ts`; Vercel `api/*` | Shared modular-monolith domain handlers, PostgreSQL, provider callbacks, cron/webhooks, and operational endpoints |
| Workflow runtime | `api/_lib/workflows.ts`; `workflowMachine.ts`; workflow DB actions | Backend orchestration engine only; no current user-facing route or domain binding |

Authentication and the style-guide route remain platform-owned technical surfaces. The Assistant route itself belongs to Growth & Operations; its widget, client transport, shared UI and provider runtime remain platform capabilities. Reminder counts shown in the shell are CRM & Sales Activity data; the shell only owns their cross-route presentation.

## Ownership rules

1. Company is the canonical organization record. A client is a business relationship/role, not automatically a separate Company-like entity.
2. Competitor is a distinct market-intelligence concept; `competitor_company_links` is an explicit relationship, not evidence that the two entities are interchangeable.
3. Idea, Opportunity, ResearchProject, Solution, and CommercialProposal have different business semantics and lifecycle boundaries.
4. Pipeline stage is a sales-process concept. A workflow engine must separately own reusable template versions and runtime execution.
5. Evidence source owns provenance. Findings, needs, pains, and future research conclusions should reference evidence rather than copy untraceable claims.
6. Workspace scoping is necessary but may not be sufficient for confidential client-specific research.

## Required completion before implementation

Trace each row to exact table definitions, API action names, server authorization checks, service callers, route components, tests, and migration history. Replace every “not verified” with either a proven owner or a documented gap.
