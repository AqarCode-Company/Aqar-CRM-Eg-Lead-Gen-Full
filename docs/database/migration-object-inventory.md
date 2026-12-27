> **DDL-level document.** This inventory is produced by reading migration files, not a production database. The replay-verified inventory is [`schema-inventory.md`](schema-inventory.md), which covers `0000`–`0030` and is generated from `information_schema` and `pg_catalog`. Keep this file for DDL objects added after that catalog snapshot; do not use it as evidence about production data.

# Database Migration Inventory (DDL Object-Level)

**Inspected baseline:** Repository snapshot verified 2026-12-22; migration range `0000`–`0055`
**Scope:** Migration files `0000`–`0055`, up migrations. The range and the table count on this page are checked against the tree by `npm run check:db-counts`.
**Extraction:** `CREATE TABLE`, `ALTER TABLE`, and `CREATE INDEX` object names.  
**Not a substitute for:** a live PostgreSQL catalog dump or production data-integrity checks. Detailed relationship and tenant-integrity findings are in [Relational Ownership and Integrity Map](relational-ownership-and-integrity-map.md).

## 1. Migration-to-domain map

| Migration | New tables | Existing tables altered |
|---|---|---|
| 0000 base schema | activities, api_tokens, attachments, audit_logs, companies, contacts, countries, import_batches, import_rows, mapping_templates, opportunities, pipeline_stages, regions, saved_views, sectors, sources, tags, users, workspaces | Base schema |
| 0001 competitor intelligence | schema_migrations, competitors, competitor_services, competitor_market_presence, competitor_digital_presence, competitor_tech_claims, competitor_pricing_observations, competitor_reviews, evidence_sources, competitor_evidence_links, competitor_company_links, market_needs, market_pains, competitor_findings | import_batches, import_rows (adds entity_type) |
| 0002 assistant | assistant_settings, assistant_messages, assistant_proposals, assistant_skills, assistant_skill_runs | — |
| 0003 assistant providers | assistant_providers | assistant_settings, assistant_messages |
| 0004 assistant skills | assistant_skill_versions, assistant_eval_runs | assistant_skills, assistant_skill_runs |
| 0005 provider last test | — | assistant_providers |
| 0006 company field sources | company_field_sources | — |
| 0007 campaigns | campaigns, campaign_steps, campaign_targets, campaign_sends, email_suppressions, email_domain_state | — |
| 0008 communications | comms_events, comms_outbox | — |
| 0009 ICP profiles | icp_profiles | — |
| 0010 jobs | jobs, job_items | — |
| 0011 social | social_accounts, social_calendars, social_posts, social_replies, social_metrics, social_ad_reads | — |
| 0012 social data deletion | social_data_deletion_requests | — |
| 0013 channels | channel_accounts, channel_conversations, channel_messages, channel_handoffs, whatsapp_templates | — |
| 0014 template screen | — | whatsapp_templates |
| 0015 demo flag | — | companies |
| 0016 chatbot service | chatbots, chatbot_answers, chatbot_decisions, chatbot_staff_sends | channel_accounts, channel_messages, channel_conversations |
| 0017 website pricing | website_pricing_plans, website_pricing_history | — |
| 0018 chatbot transports | — | social_accounts, channel_accounts, chatbots |
| 0019 demo workspace | — | workspaces |
| 0020 channel feeds | channel_feeds, channel_feed_nights | — |
| 0021 work matching | skill_profiles, work_posts | — |
| 0022 website add-ons | website_pricing_addons, website_pricing_addon_history | — |
| 0023 API rate limits | api_rate_limits | — |
| 0024 channel feed retries | — | channel_feeds |
| 0025 workspace-qualified campaign/job FKs | — | companies, contacts, campaigns, campaign_steps, campaign_targets, campaign_sends, jobs, job_items |
| 0026 social OAuth states | social_oauth_states | — |
| 0027 workspace-qualified social/channel FKs | — | social_accounts, social_calendars, social_posts, channel_feeds, channel_feed_nights |
| 0028 workspace-qualified channel conversations | — | channel_accounts, channel_conversations |
| 0029 workspace-qualified channel handoffs | — | channel_handoffs |
| 0031 API token and rate-limit integrity | — | api_tokens (unique token hash), api_rate_limits (workspace FK) |
| 0032 DB-action rate limits | — | api_rate_limits (action CHECK extended) |
| 0033 social post publishing status | — | social_posts (status CHECK extended) |
| 0034 ideas | ideas | — |
| 0035 validate api_rate_limits workspace FK | — | api_rate_limits (constraint validated) |
| 0036 workflow foundation | workflow_templates, workflow_template_versions, workflow_stage_definitions, workflow_transition_rules, workflow_instances, workflow_stage_runs, workflow_assignments, workflow_approvals, workflow_events | — |
| 0037 workspace-qualified competitor FKs | — | competitors, competitor_services, evidence_sources, competitor_evidence_links |
| 0038 capability evidence links | — | competitor_evidence_links |


## 2. Verified core foreign-key relationships

The base schema and competitor migration establish the following important links:

- Workspace is the tenant root; most workspace-owned tables reference `crm.workspaces(id)`.
- Company, Contact, Opportunity, Activity, Attachment and import records are workspace-scoped.
- Contact and Opportunity carry logical company_id relationships, but the base migration does not declare FKs for these links; see the [Relational Ownership and Integrity Map](relational-ownership-and-integrity-map.md) for the verified gap list.
- Competitor child records reference Competitor; pricing observations may reference a CompetitorService.
- CompetitorEvidenceLink references EvidenceSource; CompetitorCompanyLink references both Competitor and Company.
- MarketNeed and MarketPain can reference EvidenceSource.
- CompetitorFinding can optionally reference Competitor and Company.
- Campaign steps/targets/sends reference Campaign; targets reference Company and optional Contact; sends reference target and optional step.
- Communication events and outbox rows may reference Company, Contact, Campaign, CampaignTarget and CampaignStep.
- Social calendars are workspace-qualified to their social account; social posts are workspace-qualified to both calendar and account. Channel feed nights are workspace-qualified to their feed. Migration 0027 adds these as `NOT VALID` constraints so new writes are protected while historical mismatches remain available for aggregate audit and reviewed remediation before explicit validation.

## 3. High-value table groups

The migration chain defines 109 tables across migrations 0000–0055 (0028–0033, 0035, 0037 and 0038 add constraints/indexes only; 0034 adds `ideas`, 0036 adds nine workflow tables, 0040 adds three Solution Studio tables and 0043 adds three Delivery & Success tables, 0046 adds `delivery_checklist_items`, 0047 adds the three solution feature and blueprint tables, 0053 adds the five research project tables, and 0055 adds proposal templates and client links). The checked-in db/schema.sql is a 34-table snapshot and is not a substitute for applying the full migration chain; see the relational ownership map.

### CRM and reference data
`workspaces`, `users`, `companies`, `contacts`, `opportunities`, `pipeline_stages`, `activities`, `attachments`, `sectors`, `countries`, `regions`, `sources`, `tags`, `saved_views`, `audit_logs`, `api_tokens`.

### Imports
`import_batches`, `import_rows`, `mapping_templates`.

### Market intelligence
`competitors`, `competitor_services`, `competitor_market_presence`, `competitor_digital_presence`, `competitor_tech_claims`, `competitor_pricing_observations`, `competitor_reviews`, `evidence_sources`, `competitor_evidence_links`, `competitor_company_links`, `market_needs`, `market_pains`, `competitor_findings`, `company_field_sources`.

### Assistant and evaluation
`assistant_settings`, `assistant_messages`, `assistant_proposals`, `assistant_skills`, `assistant_skill_runs`, `assistant_providers`, `assistant_skill_versions`, `assistant_eval_runs`.

### Sales engagement and communications
`campaigns`, `campaign_steps`, `campaign_targets`, `campaign_sends`, `email_suppressions`, `email_domain_state`, `icp_profiles`, `comms_events`, `comms_outbox`.

### Jobs, social, channels and chatbot
`jobs`, `job_items`, `social_accounts`, `social_oauth_states`, `social_calendars`, `social_posts`, `social_replies`, `social_metrics`, `social_ad_reads`, `social_data_deletion_requests`, `channel_accounts`, `channel_conversations`, `channel_messages`, `channel_handoffs`, `whatsapp_templates`, `chatbots`, `chatbot_answers`, `chatbot_decisions`, `chatbot_staff_sends`, `channel_feeds`, `channel_feed_nights`.

### Commercial configuration and platform operations
`website_pricing_plans`, `website_pricing_history`, `website_pricing_addons`, `website_pricing_addon_history`, `skill_profiles`, `work_posts`, `api_rate_limits`.

## 4. Index inventory (object names)

Index names were extracted from the up migrations. This is not a validation of index definitions or uniqueness semantics.

- 0000: `activities_ws_company_idx`, `activities_ws_due_idx`, `activities_ws_occurred_idx`, `activities_ws_open_idx`, `api_tokens_ws_idx`, `attachments_ws_company_idx`, `audit_logs_ws_created_idx`, `audit_logs_ws_entity_idx`, `companies_ws_active_idx`, `companies_ws_batch_idx`, `companies_ws_name_idx`, `companies_ws_phone_idx`, `companies_ws_region_idx`, `companies_ws_sector_idx`, `companies_ws_stage_idx`, `companies_ws_updated_idx`, `contacts_ws_active_idx`, `contacts_ws_company_idx`, `countries_ws_idx`, `import_batches_ws_idx`, `import_rows_ws_batch_idx`, `mapping_templates_ws_idx`, `opportunities_ws_active_idx`, `opportunities_ws_company_idx`, `opportunities_ws_stage_idx`, `opportunities_ws_status_idx`, `opportunities_ws_updated_idx`, `pipeline_stages_ws_idx`, `regions_parent_idx`, `regions_ws_idx`, `saved_views_ws_idx`, `sectors_ws_idx`, `sources_ws_idx`, `tags_ws_idx`.
- 0001: `competitors_ws_name_uidx`, `competitors_ws_status_idx`, `competitors_ws_type_idx`, `competitors_ws_updated_idx`, `competitors_ws_batch_idx`, `competitor_services_ws_comp_idx`, `competitor_presence_ws_comp_idx`, `competitor_presence_ws_region_idx`, `competitor_digital_ws_comp_idx`, `competitor_tech_ws_comp_idx`, `competitor_pricing_ws_comp_idx`, `competitor_reviews_ws_comp_idx`, `evidence_sources_ws_url_uidx`, `competitor_evidence_ws_unique`, `competitor_evidence_ws_entity_idx`, `competitor_company_ws_unique`, `competitor_company_ws_company_idx`, `market_needs_ws_status_idx`, `market_pains_ws_idx`, `competitor_findings_ws_status_idx`, `competitor_findings_ws_competitor_idx`, `import_batches_entity_type_idx`.
- 0002: `assistant_messages_thread_idx`, `assistant_proposals_ws_idx`, `assistant_skill_runs_skill_idx`.
- 0003: `assistant_providers_ws_idx`.
- 0004: `assistant_eval_runs_skill_idx`, `assistant_skill_runs_case_arm_idx`.
- 0006: `company_field_sources_company_idx`, `company_field_sources_proposal_idx`.
- 0007: `campaigns_ws_idx`, `campaign_targets_queue_idx`, `campaign_sends_external_idx`.
- 0008: `comms_events_external_idx`, `comms_events_company_idx`, `comms_events_contact_idx`, `comms_outbox_queue_idx`.
- 0009: `icp_profiles_name_idx`.
- 0010: `jobs_ws_idx`, `job_items_queue_idx`.
- 0011: `social_accounts_ws_idx`, `social_accounts_external_idx`, `social_accounts_page_idx`, `social_accounts_external_only_idx`, `social_calendars_ws_idx`, `social_posts_calendar_idx`, `social_posts_queue_idx`, `social_replies_inbox_idx`.
- 0012: `social_data_deletion_requests_code_idx`, `social_data_deletion_requests_received_idx`.
- 0013: `channel_conversations_window_idx`, `channel_messages_inbox_idx`, `channel_handoffs_open_idx`.
- 0014: `whatsapp_templates_status_idx`.
- 0015: `companies_not_demo_idx`.
- 0016: `chatbot_one_channel_draft`, `chatbot_decisions_bot_idx`, `chatbot_messages_conversation_idx`.
- 0018: `channel_accounts_social_account_idx`.
- 0020: `channel_feeds_workspace_idx`, `channel_feeds_out_token_idx`, `channel_feed_nights_workspace_idx`.
- 0021: `work_posts_workspace_idx`.
- 0024: `channel_feeds_due_idx`.
- 0026: `social_oauth_states_expiry_idx`, `social_oauth_states_workspace_idx`.
- 0027: `social_accounts_workspace_id_uidx`, `social_calendars_workspace_id_uidx`, `channel_feeds_workspace_id_uidx`.
- 0028: `channel_accounts_workspace_id_uidx`.
- 0029: no new index; adds the `channel_handoffs_workspace_conversation_fk` constraint.
- 0031: `api_tokens_token_hash_uidx` (unique); adds the `api_rate_limits_workspace_fk` constraint (`NOT VALID`).

## 5. Destructive and compatibility risks

- The base migration's down script must be treated as destructive to the CRM schema; never use it against production.
- Several migrations alter existing tables, so rollback order and dependency ordering matter.
- Migrations 0014, 0015, 0016, 0018, 0019 and 0024 modify existing structures; these need before/after schema inspection and rollback review.
- A reconstructed baseline may behave differently on a partially provisioned database than on a clean database.
- Do not infer production schema parity from the checked-in migration chain alone.

## 6. Remaining extraction work

- [x] Source-level relationship and tenant-ownership pass documented in [Relational Ownership and Integrity Map](relational-ownership-and-integrity-map.md).
- [ ] Live/scrubbed database orphan and cross-workspace mismatch validation remains open.

- [ ] Parse every column definition: type, nullability, default, generated expression and collation.
- [ ] Extract primary keys, unique constraints, foreign keys, checks, exclusions, cascades and deferrability.
- [ ] Extract triggers, functions, views, enums and extensions.
- [ ] Parse every down migration and classify destructive effects.
- [ ] Replay all up migrations on disposable PostgreSQL 16 and capture `pg_catalog` output.
- [ ] Compare a scrubbed production schema snapshot to the migration-built schema.
- [ ] Generate a current-state ERD from actual FK constraints (separate from the proposed target ERD).

This inventory is a verified object-name baseline only. It is intentionally not presented as a complete schema audit.
