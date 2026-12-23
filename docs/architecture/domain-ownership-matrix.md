# Domain and Business-Application Ownership Matrix

**Baseline:** `main` at `2c77acb` (2026-12-20), rechecked against `src/App.tsx`, feature/service modules, DB handlers, and migrations.

**Status:** Current implementation ownership is separated from the proposed seven-app destination. Each existing user-facing business feature has exactly one target application. Platform-only surfaces are explicitly assigned to shared platform packages, not an eighth business app. Per-handler authorization evidence remains maintained in the [API Action Catalogue](../architecture/api-action-catalogue-and-authorization.md) and security matrix. The table-level registry is the [Canonical Entity Registry](../domain/canonical-entity-registry.md).

**Governing plan:** [General Plan](general-plan.md) states the target business responsibility and capabilities of all seven applications. This matrix records what each application owns today and what it is the target owner of; where a capability in the plan has no implementation, the matrix marks it target state and the plan's rule applies: do not report proposed functionality as implemented.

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
| Idea | `crm.ideas` (migration `0034_ideas.sql`), with workspace-qualified sector and company relations | `ideaService.ts`; `api/_lib/ideas.ts`; actions `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert` | `/ideas` (`IdeasView`) | Venture Studio; preserve distinct lifecycle from Company and Opportunity |
| Research projects | No canonical table verified | Not verified | Market intelligence exists but not a project lifecycle | New domain candidate after Phase 0 |
| Solutions | No canonical table verified | Not verified | Not verified | New domain candidate after Phase 0 |
| Commercial proposals | No dedicated canonical entity verified | Assistant proposal exists but is not equivalent | Not verified | New domain candidate after semantic/API audit |
| Workflow engine | `crm.workflow_*` tables in migration `0036_workflow_foundation.sql` | Explicit authenticated workflow actions in `api/_lib/workflows.ts` | No workflow designer UI or current React caller | Shared Platform orchestration; keep separate from sales pipeline and defer domain subject bindings |
| Client success / support case | No dedicated canonical entity verified | Activities/comms may cover part of lifecycle | Activities, channels | Investigate gap; do not create duplicate client or support tables prematurely |

## Seven-app destination ownership

The entries below are target boundaries inferred from implemented responsibilities, not an approved redesign or evidence that the empty applications already exist. Route and feature inventories live in the [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md); this table assigns their single destination owner.

| Target business application | Existing owned feature(s) and route(s) | Canonical data / responsibility evidence | Status |
|---|---|---|---|
| **Venture Studio** | Ideas — `/ideas` | `crm.ideas`; `ideaService.ts` and `api/_lib/ideas.ts`; Ideas may reference Company and Sector and convert to an Opportunity | Existing feature; no duplicate Idea entity |
| **Market Research** | Competitor and intelligence workspace — `/competitors`, `/competitors/:id` (directory, overview, import, compare, intelligence, insights, settings) | `crm.competitors`, `competitor_*`, `evidence_sources`, `market_needs`, `market_pains`, `competitor_findings`; source modules under `api/_lib/` | Existing feature; ResearchProject lifecycle is not implemented |
| **Solution Studio** | No current route or feature. Target-state capability: **Solution Design and Product Development** - problem-to-solution mapping, solution workspace, solution brief, requirements, features, scope management, feasibility assessment, risk assessment, alternatives, solution versions, approval, delivery blueprint ([General Plan](general-plan.md), Application 03) | No canonical Solution entity, service, handler, or UI found in the inspected `src/features`, `src/services`, `api/_lib`, or migrations | Target-state capabilities only, no existing implementation verified. Do not move Ideas or findings here by name, create no tables and claim no functionality until the domain gap and ownership are proven |
| **Commercial Hub** | Websites and quote/pricing workspace — `/websites`, `/websites/pricing` | Website kit/quote UI; `crm.website_pricing_*` and history/add-on handlers; no proven Opportunity-backed CommercialProposal record | Existing product/pricing features; proposal lifecycle is not implemented |
| **CRM & Sales** | Dashboard `/`; Prospects `/prospects`; Companies `/companies` and `/companies/:id`; Contacts `/contacts`; Opportunities `/opportunities`; Activities `/activities`; Follow-ups `/follow-ups`; Quick Add shell dialog | `crm.companies`, `contacts`, `opportunities`, `pipeline_stages`, `activities`, plus CRM reference data, attachments, communications context, and reminder summaries | Existing CRM capabilities; canonical owner for sales/account records |
| **Delivery & Success** | No current dedicated route, delivery workspace, support-case feature, or customer-success aggregate found. Target-state capability: **Post-Sale Delivery and Customer Lifecycle** - sales handover, client onboarding, delivery projects, milestones, deliverables, client documents, support cases, SLA management, customer health, renewal, expansion ([General Plan](general-plan.md), Application 06) | Activities, communications, jobs, and social channels exist, but each has another current responsibility and does not prove a delivery/support domain | Target-state capabilities only, no existing implementation verified. Client Success is a candidate domain: create no tables and claim no functionality until the domain gap and ownership are proven. Sales handover, client onboarding, delivery projects, milestones and deliverables are modelled by migration `0040_delivery_projects`; **renewal and expansion are not modelled**, and no table records them yet |
| **Growth & Operations** | Imports `/imports`; Assistant `/assistant`; Campaigns `/campaigns`; Jobs `/jobs`; Social `/social`; Channels `/channels`; Matching `/matching`; Reports `/reports`; Settings `/settings`; public legal/data-deletion pages | Import batches/mappings, assistant settings/proposals/evaluations, campaigns/ICP, job execution, social/chatbot/templates, channel feeds, work matching, audit/reporting, workspace/admin settings | Existing operational and acquisition features; ownership is at feature level, with provider runtimes shared by Platform |

## Shared Platform packages (not an app)

These capabilities support one or more business applications and do not receive a business-app route owner:

| Platform capability | Existing implementation evidence | Proposed package responsibility |
|---|---|---|
| Identity and tenant context | `src/firebase/AuthProvider.tsx`; `api/_lib/tokenAuth.ts`; `api/_lib/db.ts` | Firebase session UI, verified server identity, workspace context, and auth errors |
| API client and contracts | `src/services/pgClient.ts`; `/api/db/:action`; `api/_lib/dbActions.ts`; OpenAPI generator | Authenticated transport, action/DTO contracts, errors, cancellation, and API version compatibility |
| App shell and navigation | `src/components/layout/AppShell.tsx`; `src/App.tsx` | Shared shell, route links, command palette, global notifications, and cross-route widget mounting |
| Design system and accessibility | `src/components/ui/`, `src/styles/`, `/style` reference route | UI primitives, tokens, form controls, keyboard/focus patterns, responsive and RTL/LTR foundations |
| Locale and direction | `src/i18n/I18nContext.tsx`, `ar.json`, `en.json` | Arabic/English message loading, locale persistence, document language and text direction |
| Import plumbing | `src/services/importService.ts`, `competitorImportService.ts`; shared import handlers | File/sheet parsing, mapping and batch mechanics shared by Growth & Operations' `/imports` route and Market Research's competitor import; each feature keeps its own user journey and data owner |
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
