> **Scope note (Phase 4).** This analysis was performed against migrations `0000`-`0024` and its findings are preserved as written, because they explain why the write path and the foreign keys look the way they do. The counts have moved: the chain now ends at `0035`, the schema has 80 tables plus one view (not 78 tables), and migrations `0025`-`0030` added 21 composite workspace-qualified foreign keys and validated them, closing several gaps listed below. For current numbers use [`schema-inventory.md`](schema-inventory.md) and [`discovery.md`](discovery.md); for current enforcement use `api/_lib/db.ts` `WRITE_RELATIONSHIPS` and `scripts/audit-tenant-integrity.mjs`.

# Relational Ownership and Integrity Map

**Audit ref:** cd3f4cb8fb33521c53630d8907e4ea467afff995  

**Scope:** db/migrations/0000–0024 up migrations, rollback samples, db/schema.sql, migration scripts, CI and local rig setup. Later migrations `0025`–`0035` exist in the current snapshot (2026-12-20) and are inventoried in [Migration Object Inventory](migration-object-inventory.md); their workspace-qualified `NOT VALID` constraints address part of the integrity findings below and do not replace a catalog replay.  

**Method:** Source-level DDL inspection. This is not a live production catalog dump; no customer data was accessed or changed.

## 1. Executive findings

1. The versioned migration chain defines **78 tables** across CRM, intelligence, assistant, campaigns, communications, jobs, social, channels, chatbot, pricing, feeds and operations.
2. The base CRM migration enforces workspace ownership for core tables, but most business-to-business relationships inside CRM are **not database-enforced foreign keys**. The application must validate them correctly.
3. The competitor-intelligence migration is more explicit about relational links, but many foreign keys reference a globally unique id without also asserting that child and parent share the same workspace_id. A valid FK can therefore still permit a cross-workspace mismatch if a write path fails to validate ownership.
4. The chatbot migrations introduce stronger composite-key patterns that bind workspace and channel/account identifiers together. This is a useful pattern to reuse.
5. Evidence and conversion references contain polymorphic or array-based links that PostgreSQL cannot validate with ordinary single-table foreign keys.
6. db/schema.sql is a partial/legacy snapshot (34 table definitions), while db/migrations/0000–0024 define the full current migration history (78 tables). npm run db:apply runs the snapshot; npm run db:migrate runs the versioned migrations. CI runs db:migrate. Do not treat the snapshot as a complete replacement for the migration chain.
7. No persisted workspace-membership/role-assignment table is defined in these migrations. This does not prove there are no external/custom-claim checks, but the relational model itself does not represent a multi-member workspace authorization graph.

## 2. Ownership model

The tenant root is crm.workspaces. Its id is documented as the Firebase Auth UID of the owner; owner_id is a separate required field. Core and feature tables generally carry workspace_id.

### Ownership observations

- The base migration adds workspace foreign keys with ON DELETE CASCADE to core workspace-owned tables.
- Most later domain tables also reference workspaces(id) with cascade delete.
- Website pricing plans/history are intentionally global and are not workspace-owned; their migration comments state that only dedicated admin handlers may write them.
- crm.users exists, but workspaces.owner_id is not declared as a foreign key to users(id) in the base DDL.
- No workspace_members, workspace_roles, or equivalent membership table is created by migrations 0000–0024.
- workspace_id being present on a row is not, by itself, proof that every other referenced row belongs to the same workspace.

## 3. Core CRM relationship audit

### 3.1 Relationships declared by columns but not enforced by base-schema foreign keys

The base schema defines these logical relationships using IDs, indexes, and application semantics, but its FK constraints only bind the listed tables to workspaces(id).

| Child table / column | Intended parent | DDL enforcement in base migration | Risk if server validation is incomplete |
|---|---|---|---|
| companies.sector_id | sectors.id | No FK | Company can reference missing or wrong-workspace sector |
| companies.country_id | countries.id | No FK | Invalid country reference |
| companies.governorate_id / city_id / area_id | regions.id | No FK | Broken region hierarchy or cross-workspace region |
| companies.source_id | sources.id | No FK | Orphaned source |
| companies.import_batch_id | import_batches.id | No FK | Company can outlive or mismatch its import batch |
| companies.tag_ids | tags.id[] | No FK (array) | Missing/deleted tags and cross-workspace tag IDs |
| companies.current_stage_code | pipeline_stages.code | No FK (code, not ID) | Invalid stage or wrong-sector stage |
| contacts.company_id | companies.id | No FK | Orphaned contact or contact linked to another workspace's company |
| opportunities.company_id | companies.id | No FK | Orphaned or cross-workspace opportunity |
| opportunities.sector_id / stage_id / stage_code | sectors / pipeline_stages | No FK | Stage/sector mismatch |
| opportunities.import_batch_id | import_batches.id | No FK | Orphaned import lineage |
| activities.company_id | companies.id | No FK | Timeline row can reference a missing or foreign company |
| activities.contact_id | contacts.id | No FK | Activity contact may not belong to the selected company |
| activities.opportunity_id | opportunities.id | No FK | Activity may reference unrelated opportunity |
| activities.import_batch_id | import_batches.id | No FK | Orphaned import lineage |
| attachments.company_id / opportunity_id | companies / opportunities | No FK | Attachment can become detached or cross-linked |
| regions.country_id / parent_id | countries / regions | No FK | Invalid or cyclic geographic hierarchy |
| pipeline_stages.sector_id | sectors.id | No FK | Stage can refer to an invalid sector |
| import_rows.batch_id / company_id | import_batches / companies | No FK | Import history may be detached from its batch or result |
| import_batches.default_sector_id / default_country_id / default_region_id | Reference data | No FK | Invalid defaults during import |
| saved_views.entity | Domain entity name | Text only | No referential guarantee by design |

These are schema-integrity gaps, not proof that current rows are invalid. The API may perform checks in service/handler code. Before adding constraints, run orphan, workspace-mismatch, and duplicate checks against a scrubbed copy of the actual database.

### 3.2 Core CRM relationship picture

The following are logical relationships inferred from column names. Only workspace ownership is enforced for most of these core records.

- Workspace → companies, contacts, opportunities and activities: enforced ownership FK.
- Company → contacts and opportunities: logical link only; no base FK.
- Company → activities and attachments: logical link only; no base FK.
- Contact → activities: logical link only; no base FK.
- Opportunity → activities and attachments: logical link only; no base FK.
- Sector/country/region/stage/source/tag → company: logical reference only; no base FK.

## 4. Domain relationships that are enforced

### 4.1 Competitor intelligence

The competitor migration explicitly separates competitors from CRM companies. Its comment states competitors are market vendors and CRM companies are prospects; they meet through competitor_company_links.

Enforced relationships include:
- Competitor child records → competitors: services, market presence, digital presence, tech claims, pricing observations and reviews.
- Pricing observations → optional competitor_services (ON DELETE SET NULL).
- Competitor evidence links → evidence_sources (ON DELETE CASCADE).
- Competitor-company links → competitors and companies (ON DELETE CASCADE).
- Market needs/pains → optional evidence source (ON DELETE SET NULL).
- Competitor findings → optional competitor/company (ON DELETE SET NULL).

Integrity limitations:
- Many of these FKs use the parent's id only, while the child separately stores workspace_id. They do not enforce child.workspace_id = parent.workspace_id.
- Competitor market presence region IDs are plain text, not FKs to the canonical regions table.
- competitor_evidence_links.entity_type + entity_id is polymorphic; it cannot guarantee the entity exists in the table implied by entity_type.
- competitor_findings.evidence_source_ids is a text array and converted_opportunity_id is not FK-constrained.
- market_needs.covered_by is free text; it does not enforce a link to a solution/service.
- competitor_company_links is the canonical bridge. Do not merge competitors into companies or duplicate competitor records in CRM.

### 4.2 Assistant, proposals and provenance

Enforced:
- Assistant settings/messages/proposals/skills are workspace-owned.
- Assistant skill runs → assistant_skills.
- Skill versions → assistant_skills; unique (skill_id, version).
- Evaluation runs → assistant_skills; skill-run rows can reference an evaluation run.
- Assistant provider rows are workspace-owned; provider label is unique per workspace.
- Assistant settings may reference a provider, but the provider reference is nullable and uses ON DELETE SET NULL.

Not enforced:
- company_field_sources.company_id is not an FK to companies.
- company_field_sources.proposal_id is not an FK to assistant proposals.
- assistant_messages.provider_id is added as a plain column, not an FK.
- assistant_eval_runs.provider_id is also plain text.
- Proposal payloads are JSONB; embedded entity IDs need application-level validation at decision/apply time.

### 4.3 Campaigns and communications

Enforced:
- Campaign → campaign steps, targets and sends.
- Campaign target → company; optional contact.
- Campaign send → target; optional step.
- Communication event → optional company, contact and campaign.
- Communication outbox → optional campaign, target and step.
- Suppression and domain-state records use workspace-scoped composite primary keys.

Integrity limitations:
- Campaign and target links generally reference parent IDs without composite workspace equality. A mismatched workspace_id can still be possible at the DB layer if application checks fail.
- A target's contact is not constrained to belong to its company.
- A send's campaign_id, target_id, and step_id are individually constrained but the DDL does not assert that all three belong to the same campaign.
- comms_events.company_id and contact_id are independently nullable links; there is no DB constraint that the contact belongs to the company.
- comms_outbox state and claim lifecycle needs worker-level concurrency/retry tests; FK integrity does not provide delivery idempotency.

### 4.4 Jobs

- job_items.job_id → jobs.id with cascade.
- job_items.company_id → companies.id with cascade.
- Both rows carry workspace_id, but the FK does not bind it to the parent row's workspace.

### 4.5 Social publishing and channel inbox

Enforced:
- Social calendars → social accounts.
- Social posts → calendars and accounts.
- Social replies, metrics and ad reads → social accounts.
- Channel conversations → channel accounts; messages and handoffs → account/conversation relationships.
- Social account company and channel account company are optional links to companies.
- Migration 0018 adds a composite workspace/social-account FK for channel account linking.

Limitations:
- Most social and channel FKs do not include workspace in the referenced key.
- Social posts do not encode a DB-enforced same-workspace relationship between post, calendar and account.
- Social data deletion requests contain a Meta user identifier, confirmation code, status, timestamps and note only. The table has no `workspace_id`, no account foreign key, and no persisted workspace metadata; do not attribute a request to a tenant without a separately verified mapping.
- The publishing lifecycle still requires the separate claim/idempotency/reconciliation controls documented in the social reliability review.

### 4.6 Chatbot: stronger composite-key precedent

Migration 0016 adds explicit unique keys and composite foreign keys:
- chatbots(workspace_id, channel, channel_account_id) → channel_accounts(workspace_id, channel, id).
- chatbot_answers(workspace_id, bot_id) → chatbots(workspace_id, id).
- chatbot_decisions(workspace_id, channel_account_id, bot_id) → chatbot composite key.
- chatbot_decisions(workspace_id, channel_account_id, inbound_message_id) → channel message composite key.
- chatbot_staff_sends(workspace_id, conversation_id) → channel_conversations(workspace_id, id).

This is the best existing pattern for new tenant-owned relationships: include the tenant key in both the child FK and the parent unique key so the database rejects cross-workspace references.

### 4.7 Website pricing, feeds and work matching

- Website pricing is deliberately global. History references the plan and has a composite primary key (plan_id, version).
- Website add-on history references its add-on.
- Channel feed nights → channel feeds with cascade; both rows carry workspace IDs, but the FK uses only feed_id.
- Work matching tables are workspace-owned; they do not form a CRM-company relationship in the DDL.
- API rate limits are operational records; do not treat them as customer or workflow entities.

## 5. Tenant consistency: the distinction to preserve

A foreign key on company_id alone proves that a company with that ID exists. It does not prove the company belongs to the same workspace as the child row.

Recommended target pattern for new workspace-owned tables:

    -- Parent: keep the globally unique primary key and add a tenant-qualified unique key.
    ALTER TABLE crm.companies
      ADD CONSTRAINT companies_workspace_id_id_uk UNIQUE (workspace_id, id);

    -- Child: bind the tenant and entity together.
    ALTER TABLE crm.example_children
      ADD CONSTRAINT example_children_company_workspace_fk
      FOREIGN KEY (workspace_id, company_id)
      REFERENCES crm.companies (workspace_id, id)
      ON DELETE CASCADE;

Do not copy this blindly onto every legacy table. Before introducing a composite FK:
1. Verify intended delete behavior (CASCADE, RESTRICT, SET NULL, or soft delete).
2. Check for existing orphan rows and workspace mismatches.
3. Confirm all insert/update/import/backfill paths populate matching workspace IDs.
4. Ensure the referenced composite unique key exists and does not alter current uniqueness semantics.
5. Add constraints NOT VALID where supported, validate separately, and plan lock/availability impact.
6. Test rollback and restore against a disposable PostgreSQL copy.

## 6. Migration and schema-entrypoint discrepancy

| Entry point | Actual behavior | Current role / risk |
|---|---|---|
| npm run db:apply | Runs scripts/apply-schema.mjs against db/schema.sql | Snapshot-only path; not the full 0000–0024 history |
| npm run db:migrate | Runs sorted up migrations, recording each in crm.schema_migrations | Full versioned migration path |
| CI .github/workflows/ci.yml | Applies db:migrate to disposable PostgreSQL 16 before tests | Current PR integration gate |
| Local scripts/rig-up.sh | Runs apply-schema.mjs and then apply-migrations.mjs | Full local rig; snapshot is applied before migrations |
| db/schema.sql | 34 table definitions, including original CRM/competitor baseline and API rate limits | Does not represent all 78 tables in the current migration chain |

The migration runner:
- sorts all up migration files and ignores .down.sql;
- records applied versions in crm.schema_migrations;
- applies each migration in its own transaction;
- rolls back the current migration if it fails.

The base migration contains a guard: if crm.companies already exists, it returns without rebuilding the base. This is deliberate for the reconstructed production baseline, but means a partially provisioned database with no migration ledger must be assessed carefully before replay.

**Recommendation:** Keep db:migrate as the canonical migration path. Clearly label db:apply as legacy/bootstrap-only or deprecate it after verifying every consumer. Do not modify scripts or deployment behavior in this docs-only audit phase.

## 7. Universal-platform design implications

The planned lifecycle is a target conceptual model, not an existing schema:

Idea → Research Project → Evidence / Findings → Solution → Commercial Proposal → CRM Opportunity → Client Engagement → Client Success.

Reuse existing canonical records where the meaning matches:
- companies as the CRM prospect/client anchor;
- opportunities as qualified sales opportunities, not idea records;
- competitors as a distinct market-vendor domain;
- evidence_sources, competitor_evidence_links, market_needs, market_pains, and competitor_findings for evidence and market intelligence;
- assistant_proposals only for assistant-suggested mutations, not customer-facing commercial offers;
- campaigns and comms_events/outbox for outreach and communication, not as a general workflow engine.

Workflow tables in migration `0036_workflow_foundation.sql` use tenant-qualified relationships and pinned template-version references. Workflow actions are excluded from generic CRUD; future domain bindings must invoke a declared domain command rather than directly mutate business records.

Before adding Idea, Research Project, Solution, Commercial Proposal, Engagement or Workflow tables, define:
- tenant ownership and whether a record can be shared across workspaces;
- owner/assignee/approver identities and membership/role model;
- canonical links to company/opportunity and evidence;
- lifecycle status versus workflow execution status;
- versioned templates, transition audit and idempotent command processing;
- delete/archive/retention rules and evidence provenance.

## 8. Priority findings

| Priority | Finding | Action |
|---|---|---|
| P0 | Core CRM relationships are mostly not FK-enforced | Audit live/scrubbed data for orphans and workspace mismatch; then propose safe constraints |
| P0 | ID-only FKs can allow cross-workspace parent references | Use composite tenant-qualified constraints for new entities; prioritize high-risk legacy relationships |
| P1 | db:schema snapshot is incomplete relative to current migrations | Clarify/deprecate snapshot path after consumer/deployment audit |
| P1 | Polymorphic evidence links and text-array evidence IDs are not referentially validated | Define explicit typed link tables or validate centrally; do not rewrite without use-case/data audit |
| P1 | Contact-to-company consistency is not enforced for campaign/comms references | Validate both tenant and parent-child relationship in service transactions |
| P1 | No persisted workspace membership/role graph in migrations | Decide whether universal platform requires teams, roles, assignments and approvals |
| P2 | Multiple feature domains repeat workspace_id plus ID FKs without composite consistency | Standardize tenant-qualified relationship convention for new schema |
| P2 | Delete semantics differ across domains (cascade, set null, soft-delete flags, free-text references) | Create a domain retention/deletion matrix before adding new entities |

## 9. Validation still required

- [ ] Obtain a scrubbed live PostgreSQL catalog snapshot; source DDL alone cannot prove production parity.
- [ ] Run orphan checks for every logical reference listed in section 3.
- [ ] Run cross-workspace mismatch checks for every FK pair with a child workspace_id.
- [ ] Check same-company contact links only on records that actually expose `contact_id` (for example activities, campaign targets and communications records). The current base `opportunities` table has no `contact_id`; do not infer or document an Opportunity→Contact relationship without a new verified source.
- [ ] Check duplicate/invalid codes for sectors, countries, regions, stages, sources and tags.
- [ ] Inspect all triggers, functions, views, extensions, policies and grants in the live catalog.
- [ ] Validate every down migration, including irreversible data loss and constraints added outside transaction-safe patterns.
- [ ] Confirm production deployment invokes the versioned migration runner and how failures block release.
- [ ] Generate the ERD from pg_catalog after migrations on PostgreSQL 16 and compare it with a scrubbed production snapshot.
- [ ] Add negative integration tests for cross-workspace references and orphan prevention before enforcing new constraints.

No runtime code, migration, production database or customer record was changed during this audit.
