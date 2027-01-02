# Canonical Entity Registry

- **Purpose:** One row per persisted concept, with its canonical storage, owning bounded context and tenant scope, so no future domain duplicates an existing one.
- **Source baseline:** Repository snapshot, verified 2026-12-22. Extracted from the up migrations `0000`–`0040` by source inspection; not yet validated against a live PostgreSQL catalog (no database is available in this environment).
- **Evidence:** `db/migrations/*.sql`, `api/_lib/db.ts` collection map, `docs/database/relational-ownership-and-integrity-map.md`, `docs/architecture/domain-ownership-matrix.md`.
- **Status:** Current-state registry. Proposed domains that have no storage yet are listed separately in §3 and must not be treated as implemented.

## 1. Scope summary

- **135 distinct tables** in schema `crm` across migrations `0000`–`0093` (independently counted at 79 through `0029`, plus `ideas` in `0034`, the nine workflow tables in `0036`, three Solution Studio tables in `0040` and three Delivery & Success tables in `0041`, and `commercial_proposals` in `0043`, `delivery_checklist_items` in `0046`, the three solution feature and blueprint tables in `0047`, the five research project tables in `0053`, proposal templates and client links in `0055`, `competitor_markets` in `0063`, and `promotion_redemptions` in `0066`, partner agreements and attributions in `0067`, proposal collection entries in `0068`, commercial document snapshots in `0069`, contract versions and changes in `0070`, change billing links in `0071` and project costs in `0073`; later security migrations add channel-feed token hashes in `0091`, shared IP ingress limits in `0092` and unique API token hashes in `0093`).
- **124 tables carry `workspace_id`**; 8 do not: `users`, `workspaces`, `schema_migrations`, `social_data_deletion_requests`, `website_pricing_plans`, `website_pricing_history`, `website_pricing_addons`, `website_pricing_addon_history`.
- `workspace_id` is the verified Firebase UID. There is no membership, team or role table.
- Soft delete (`is_deleted`) exists on `companies`, `contacts`, `opportunities` and `competitors` only.

## 2. Registry by bounded context

All entries are **current canonical storage** unless marked otherwise.

### 2.1 Identity and tenancy

| Concept | Storage | Migration | Tenant scope | Lifecycle / notes |
|---|---|---|---|---|
| User identity | `crm.users` | 0000 | Global (Firebase uid) | Heartbeat only (`last_seen_at`); no roles. |
| Workspace / tenant root | `crm.workspaces` | 0000 | Root | `id` = Firebase uid; `owner_id` is separate. `is_demo` added in 0019. No membership graph. |
| Migration ledger | `crm.schema_migrations` | 0001 | Operational | Applied migration versions for the runner. |

### 2.2 CRM core

| Concept | Storage | Migration | Tenant scope | Lifecycle / notes |
|---|---|---|---|---|
| Company / organization | `crm.companies` | 0000 | Workspace | Soft delete. Canonical organization record; a client is a role of this record until a distinct lifecycle is proven. |
| Contact | `crm.contacts` | 0000 | Workspace | Soft delete. Person linked to a company (relationship validated in app code). |
| Opportunity | `crm.opportunities` | 0000 | Workspace | Soft delete. Sales-pipeline entity, not an Idea or workflow instance. |
| Activity / follow-up | `crm.activities` | 0000 | Workspace | Timeline, task and follow-up record. |
| Attachment | `crm.attachments` | 0000 | Workspace | File metadata; storage cleanup is separate. |
| Pipeline stage | `crm.pipeline_stages` | 0000 | Workspace | Sales-process state; not a workflow engine. |
| Saved view | `crm.saved_views` | 0000 | Workspace | The only table where generic hard delete is allowed. |
| Audit log | `crm.audit_logs` | 0000 | Workspace | Actor/change record; not a domain state history. |

### 2.3 Reference data

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Sector taxonomy | `crm.sectors` | 0000 | Workspace | The only industry taxonomy; do not duplicate. |
| Country | `crm.countries` | 0000 | Workspace | |
| Region hierarchy | `crm.regions` | 0000 | Workspace | `level` = governorate/city/area; `parent_id` hierarchy. |
| Lead source | `crm.sources` | 0000 | Workspace | |
| Tag | `crm.tags` | 0000 | Workspace | Referenced by `companies.tag_ids` array. |

### 2.4 Imports

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Import batch | `crm.import_batches` | 0000 | Workspace | `entity_type` added in 0001. |
| Import row | `crm.import_rows` | 0000 | Workspace | Per-row outcome and previous snapshot. |
| Mapping template | `crm.mapping_templates` | 0000 | Workspace | Reusable import configuration. |

### 2.5 API access

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| API token | `crm.api_tokens` | 0000 | Workspace | Stores SHA-256 hash, prefix and scopes; raw secret returned once. Migration `0093` enforces a global unique index for non-null `token_hash` values. |
| API rate limit | `crm.api_rate_limits` | 0023 | Workspace (no FK) | Fixed window per workspace/action for email, Sheets, feed reads, web search, channel sync, communications and Assistant provider calls. |
| IP ingress rate limit | `crm.api_ingress_rate_limits` | 0092 | HMAC-pseudonymized IP | Shared fixed-window bucket for unauthenticated ingress; raw IP addresses are never persisted. |

### 2.6 Market intelligence

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Competitor | `crm.competitors` | 0001 | Workspace | Soft delete. Distinct from Company; linked through `competitor_company_links`. |
| Competitor market | `crm.competitor_markets` | 0063 | Workspace | One row per competitor and market it works in; a market filed at a niche covers every type under it. |
| Competitor service | `crm.competitor_services` | 0001 | Workspace | |
| Competitor market presence | `crm.competitor_market_presence` | 0001 | Workspace | Region IDs are plain text, not FKs. |
| Competitor digital presence | `crm.competitor_digital_presence` | 0001 | Workspace | |
| Competitor tech claim | `crm.competitor_tech_claims` | 0001 | Workspace | |
| Competitor pricing observation | `crm.competitor_pricing_observations` | 0001, 0062 | Workspace | Optional link to a service and to the market system it prices; one row is one package, with its unit, the regular price an offer is cut from and the offer's last day. |
| Competitor review | `crm.competitor_reviews` | 0001 | Workspace | |
| Evidence source | `crm.evidence_sources` | 0001 | Workspace | Canonical provenance owner. |
| Competitor evidence link | `crm.competitor_evidence_links` | 0001 | Workspace | Polymorphic `entity_type` + `entity_id`; not referentially enforceable. |
| Competitor–company link | `crm.competitor_company_links` | 0001 | Workspace | Canonical bridge between the two aggregates. |
| Market need | `crm.market_needs` | 0001 | Workspace | May reference an evidence source. |
| Market pain | `crm.market_pains` | 0001, 0061 | Workspace | May reference an evidence source, a market and the main system that answers it. |
| Market system | `crm.market_systems` | 0061 | Workspace | A system a market runs on; may name one published plan or add-on that delivers it. |
| Market update | `crm.market_updates` | 0061 | Workspace | A dated change in a market; may reference a system and an evidence source. |
| Price package | `crm.price_packages` | 0062 | Workspace | A bundle of one published plan and add-ons for one market, priced below its parts and never below its floor. |
| Price offer | `crm.price_promotions` | 0062 | Workspace | A dated offer for a market or a package; a proposal may name the package and the offer it was priced with. |
| Client pain | `crm.company_pains` | 0061 | Workspace | A market pain suspected, confirmed or denied at one company. |
| Competitor finding | `crm.competitor_findings` | 0001 | Workspace | Interpreted conclusion; may convert to an opportunity. |
| Company field source | `crm.company_field_sources` | 0006 | Workspace | Provenance for assistant-enriched company fields. |

### 2.7 Assistant and AI

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Assistant settings | `crm.assistant_settings` | 0002 | Workspace | Provider reference is nullable. |
| Assistant message | `crm.assistant_messages` | 0002 | Workspace | Chat thread history. |
| Assistant proposal | `crm.assistant_proposals` | 0002 | Workspace | Internal AI change suggestion; **not** a commercial proposal. |
| Assistant skill | `crm.assistant_skills` | 0002 | Workspace | |
| Assistant skill run | `crm.assistant_skill_runs` | 0002 | Workspace | |
| Assistant provider | `crm.assistant_providers` | 0003 | Workspace | Provider configuration; secrets sealed server-side. |
| Assistant skill version | `crm.assistant_skill_versions` | 0004 | Workspace | Unique per (skill, version). |
| Assistant evaluation run | `crm.assistant_eval_runs` | 0004 | Workspace | |

### 2.8 Sales engagement

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Campaign | `crm.campaigns` | 0007 | Workspace | |
| Campaign step | `crm.campaign_steps` | 0007 | Workspace | |
| Campaign target | `crm.campaign_targets` | 0007 | Workspace | Company + optional contact. |
| Campaign send | `crm.campaign_sends` | 0007 | Workspace | |
| Email suppression | `crm.email_suppressions` | 0007 | Workspace | Composite key. |
| Email domain state | `crm.email_domain_state` | 0007 | Workspace | Composite key. |
| ICP profile | `crm.icp_profiles` | 0009 | Workspace | |

### 2.9 Communications

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Communication event | `crm.comms_events` | 0008 | Workspace | Inbound/outbound history. |
| Communication outbox | `crm.comms_outbox` | 0008 | Workspace | Delivery queue; claim/idempotency handled in code. |

### 2.10 Background jobs

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Extraction job | `crm.jobs` | 0010 | Workspace | |
| Job item | `crm.job_items` | 0010 | Workspace | Workspace-qualified FK added in 0025. |

### 2.11 Social media

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Social account | `crm.social_accounts` | 0011 | Workspace | Optional company link; provider credential stored server-side. |
| Social calendar | `crm.social_calendars` | 0011 | Workspace | |
| Social post | `crm.social_posts` | 0011 | Workspace | Approval and publishing lifecycle. |
| Social reply | `crm.social_replies` | 0011 | Workspace | Inbox. |
| Social metric | `crm.social_metrics` | 0011 | Workspace | |
| Social ad read | `crm.social_ad_reads` | 0011 | Workspace | |
| Social data deletion request | `crm.social_data_deletion_requests` | 0012 | **None** | Meta user identifier only; no workspace attribution (finding P0-F-12). |
| Social OAuth state | `crm.social_oauth_states` | 0026 | Workspace | Hashed, one-time, expiry-bounded state. |

### 2.12 Channels and chatbot

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Channel account | `crm.channel_accounts` | 0013 | Workspace | Composite tenant keys used by chatbot FKs. |
| Channel conversation | `crm.channel_conversations` | 0013 | Workspace | Workspace-qualified FK to account added in 0028. |
| Channel message | `crm.channel_messages` | 0013 | Workspace | |
| Channel handoff | `crm.channel_handoffs` | 0013 | Workspace | Workspace-qualified FK to conversation added in 0029. |
| WhatsApp template | `crm.whatsapp_templates` | 0013 | Workspace | Provider-approved templates; read/synced here. |
| Chatbot | `crm.chatbots` | 0016 | Workspace | Composite keys with channel account. |
| Chatbot answer | `crm.chatbot_answers` | 0016 | Workspace | |
| Chatbot decision | `crm.chatbot_decisions` | 0016 | Workspace | |
| Chatbot staff send | `crm.chatbot_staff_sends` | 0016 | Workspace | |

### 2.13 Channel calendar feeds

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Channel feed | `crm.channel_feeds` | 0020 | Workspace | Outbound feed token; inbound ICS sync. |
| Channel feed night | `crm.channel_feed_nights` | 0020 | Workspace | Occupied night per feed. |

### 2.14 Commercial configuration

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Website pricing plan | `crm.website_pricing_plans` | 0017 | **Global** | Intentionally not workspace-owned; admin-managed, publicly readable. |
| Website pricing history | `crm.website_pricing_history` | 0017 | **Global** | Versioned by (plan, version). |
| Website pricing add-on | `crm.website_pricing_addons` | 0022 | **Global** | |
| Website pricing add-on history | `crm.website_pricing_addon_history` | 0022 | **Global** | |

### 2.15 Innovation and discovery

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Commercial Proposal | `crm.commercial_proposals` | 0043 | Workspace | Client-facing priced offer with a revision chain (`draft`…`superseded`), a workspace-unique issued reference, and a quote snapshot. Priced from `website_pricing_*`; not an assistant proposal. |
| Proposal client link | `crm.commercial_proposal_links` | 0055 | Workspace | One live, expiring, revocable link per issued proposal; holds a hash, never the secret. |
| Proposal template | `crm.commercial_proposal_templates` | 0055 | Workspace | Named choices of an offer, with no price. Not a proposal. |
| Idea | `crm.ideas` | 0034 | Workspace | Hypothesis with its own lifecycle (`draft`…`converted`), optional sector/company, one conversion target. Not an opportunity, assistant proposal, market need or pipeline stage. |

### 2.16 Work matching

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Skill profile | `crm.skill_profiles` | 0021 | Workspace | |
| Work post | `crm.work_posts` | 0021 | Workspace | |

### 2.16 Workflow foundation (implemented in draft PR #190)

| Concept | Storage | Migration | Tenant scope | Notes |
|---|---|---|---|---|
| Workflow template | `crm.workflow_templates` | 0036 | Workspace | Stable template identity; one key per workspace. |
| Workflow template version | `crm.workflow_template_versions` | 0036 | Workspace | Draft/published/retired lifecycle; API revision creates a new draft. |
| Stage definition / transition rule | `crm.workflow_stage_definitions`, `crm.workflow_transition_rules` | 0036 | Workspace + version | Normalized graph with required input keys and approval flags. |
| Workflow instance / stage run | `crm.workflow_instances`, `crm.workflow_stage_runs` | 0036 | Workspace + instance | Instance pins a published version and tracks execution separately from domain status. |
| Assignment / approval / event | `crm.workflow_assignments`, `crm.workflow_approvals`, `crm.workflow_events` | 0036 | Workspace + run/instance | Owner-only assignments until workspace membership exists; events are append-only through APIs. |

## 3. Proposed domains without storage (not implemented)

The following are **proposed** target concepts from the [Universal Platform Evolution Plan](../roadmap/universal-platform-evolution-plan.md). They have no verified tables and must not be referenced as existing:

- Idea: **now implemented** in `0034` (see §2.15); the remaining Idea enhancements are scoring, evidence links and research/solution conversion.
- Research project: **now implemented** in `0053`. It organizes existing evidence and does not replace it.
- Solution.
- Commercial proposal (distinct from assistant proposals).
- Client engagement / support case (only if the audit proves a gap).

Each requires an owner, lifecycle, authorization policy, API contract, migration plan, tests and acceptance criteria before any table is created.

## 4. Ownership rules that the registry depends on

1. `workspaces` is the tenant root; `workspace_id` comes only from verified server identity.
2. `companies` is the canonical organization record; client/prospect is a lifecycle role, not a duplicate entity.
3. `competitors` is distinct from `companies`; the link table is the only bridge.
4. `opportunities` is a sales-pipeline entity, never an Idea or a workflow instance.
5. `pipeline_stages` is the sales process, never the workflow engine.
6. `evidence_sources` owns provenance; needs, pains and findings must reference it rather than copy untraceable claims.
7. `assistant_proposals` is internal AI output, never a client-facing commercial proposal.
8. Website pricing tables are global by design and must not be used as a tenant-scoped commercial proposal store.

## 5. Verification still required

- [ ] Replay migrations on disposable PostgreSQL 16 and compare this registry with `pg_catalog` (table, column, constraint, index, trigger).
- [ ] Compare with a scrubbed production schema snapshot.
- [ ] Confirm every `references` relationship extracted statically, including multi-constraint `ALTER TABLE` statements.
- [ ] Classify every table's delete/retention semantics (cascade, set null, soft delete, free-text reference).

- Research-to-solution provenance: `crm.research_brief_links` (0081) links existing findings and briefs within a workspace. Each pair is unique and both parents are enforced by composite foreign keys.
- Commercial catalog selection: `crm.commercial_proposal_catalog_lines` (0082) links workspace proposals to native catalog entries in selection order. Proposal snapshots retain their original prices.

- Expansion provenance: `crm.opportunities.source_delivery_project_id` (0083) references the delivered project for the same company. CRM owns the opportunity and Delivery supplies its origin.
- Delivery proposal selection: `crm.delivery_projects.selected_proposal_id` (0084) references a proposal for the same opportunity and workspace.
