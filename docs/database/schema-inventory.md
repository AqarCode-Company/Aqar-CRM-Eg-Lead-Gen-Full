# Schema Inventory (Generated From a Replay)

- **Status:** Phase 4 deliverable. This is the canonical table inventory.
- **Source:** the full migration chain (`0000`-`0030`) applied to a fresh, disposable PostgreSQL server, then read from `information_schema` and `pg_catalog`. Not hand-written, and not derived from `db/schema.sql` (a 34-table snapshot).
- **Totals:** 79 tables, 950 columns across those tables, one view (`crm.inbox_items`, 24 columns), 138 foreign keys (21 composite workspace-qualified), 24 unique constraints, 79 check constraints, 213 indexes, 0 triggers, 0 stored functions in `crm`.
- **Scope note:** the replay above stops at `0030`. Migrations `0031`-`0036` came after it: `0031`-`0033` add constraints and indexes, `0034` adds one table, `crm.ideas` (with `ideas_workspace_sector_fk` and `ideas_workspace_company_fk`), `0035` validates the `api_rate_limits` workspace foreign key, and `0036` adds the nine `crm.workflow_*` tables with 14 foreign keys (12 of them workspace-qualified composites), 21 unique constraints, 30 check constraints and 43 indexes. `0036` also adds the chain's only three triggers, backed by two `crm` functions; the totals above stay the `0030` baseline. The current chain produces 89 tables plus the view. Regenerate this file from a fresh replay to fold them in; until then, treat the numbers above as the `0030` baseline.
- **Supersedes:** `docs/database/migration-object-inventory.md`, which stopped at migration `0027` and is now historical.

## How to regenerate

```bash
# a disposable server; the repository's own rig does this in scripts/rig-up.sh
DATABASE_URL="postgresql://.../scratch?sslmode=disable" node scripts/apply-migrations.mjs

psql "$DATABASE_URL" -At -c "select table_name from information_schema.tables where table_schema='crm' and table_type='BASE TABLE' order by 1"
psql "$DATABASE_URL" -At -c "select conrelid::regclass::text, conname, contype::text, pg_get_constraintdef(oid) from pg_constraint where connamespace='crm'::regnamespace order by 1,3,2"
psql "$DATABASE_URL" -At -c "select tablename, indexname, indexdef from pg_indexes where schemaname='crm' order by 1,2"
```

If the numbers here disagree with a replay, the replay wins. Correct this file in the same change.

## Per-table matrix

Counts are per table. "Composite workspace FKs" counts foreign keys of the form `(workspace_id, <column>) references <parent>(workspace_id, id)`, which are the ones that make cross-tenant references impossible at the database level.

| Table | Columns | Foreign keys | Composite workspace FKs | Unique | Check | Indexes |
| --- | --- | --- | --- | --- | --- | --- |
| `crm.companies` | 35 | 1 | 0 | 0 | 0 | 11 |
| `crm.social_posts` | 27 | 5 | 2 | 0 | 4 | 3 |
| `crm.competitors` | 22 | 1 | 0 | 0 | 0 | 6 |
| `crm.channel_messages` | 21 | 3 | 0 | 2 | 2 | 5 |
| `crm.opportunities` | 21 | 1 | 0 | 0 | 0 | 6 |
| `crm.assistant_providers` | 19 | 1 | 0 | 1 | 1 | 3 |
| `crm.competitor_services` | 19 | 2 | 0 | 0 | 0 | 2 |
| `crm.import_batches` | 19 | 1 | 0 | 0 | 0 | 3 |
| `crm.social_replies` | 19 | 2 | 0 | 1 | 3 | 3 |
| `crm.competitor_digital_presence` | 18 | 2 | 0 | 0 | 0 | 2 |
| `crm.activities` | 17 | 1 | 0 | 0 | 0 | 5 |
| `crm.assistant_skill_runs` | 17 | 3 | 0 | 0 | 1 | 3 |
| `crm.competitor_pricing_observations` | 17 | 3 | 0 | 0 | 0 | 2 |
| `crm.social_accounts` | 17 | 2 | 0 | 1 | 2 | 7 |
| `crm.channel_feeds` | 16 | 2 | 0 | 1 | 3 | 6 |
| `crm.jobs` | 16 | 1 | 0 | 0 | 2 | 3 |
| `crm.assistant_skills` | 15 | 1 | 0 | 1 | 1 | 2 |
| `crm.campaign_sends` | 15 | 7 | 3 | 1 | 3 | 3 |
| `crm.channel_conversations` | 15 | 3 | 1 | 2 | 0 | 4 |
| `crm.comms_events` | 15 | 4 | 0 | 0 | 4 | 4 |
| `crm.competitor_findings` | 15 | 3 | 0 | 0 | 0 | 3 |
| `crm.competitor_reviews` | 15 | 2 | 0 | 0 | 0 | 2 |
| `crm.contacts` | 15 | 1 | 0 | 0 | 0 | 4 |
| `crm.social_ad_reads` | 15 | 2 | 0 | 1 | 0 | 2 |
| `crm.campaigns` | 14 | 1 | 0 | 0 | 1 | 3 |
| `crm.comms_outbox` | 14 | 4 | 0 | 0 | 2 | 2 |
| `crm.competitor_market_presence` | 14 | 2 | 0 | 0 | 0 | 3 |
| `crm.social_calendars` | 14 | 3 | 1 | 1 | 1 | 4 |
| `crm.whatsapp_templates` | 14 | 2 | 0 | 1 | 2 | 3 |
| `crm.work_posts` | 14 | 1 | 0 | 0 | 2 | 2 |
| `crm.assistant_messages` | 13 | 1 | 0 | 0 | 1 | 2 |
| `crm.campaign_targets` | 13 | 7 | 3 | 1 | 3 | 4 |
| `crm.import_rows` | 13 | 1 | 0 | 0 | 0 | 2 |
| `crm.social_metrics` | 13 | 2 | 0 | 1 | 1 | 2 |
| `crm.assistant_proposals` | 12 | 1 | 0 | 0 | 1 | 2 |
| `crm.audit_logs` | 12 | 1 | 0 | 0 | 0 | 3 |
| `crm.channel_accounts` | 12 | 3 | 1 | 2 | 2 | 5 |
| `crm.market_needs` | 12 | 2 | 0 | 0 | 0 | 2 |
| `crm.countries` | 11 | 1 | 0 | 0 | 0 | 2 |
| `crm.job_items` | 11 | 5 | 2 | 0 | 1 | 2 |
| `crm.market_pains` | 11 | 2 | 0 | 0 | 0 | 2 |
| `crm.regions` | 11 | 1 | 0 | 0 | 0 | 3 |
| `crm.workspaces` | 11 | 0 | 0 | 0 | 0 | 1 |
| `crm.attachments` | 10 | 1 | 0 | 0 | 0 | 2 |
| `crm.campaign_steps` | 10 | 3 | 1 | 1 | 2 | 3 |
| `crm.company_field_sources` | 10 | 1 | 0 | 0 | 0 | 3 |
| `crm.competitor_tech_claims` | 10 | 2 | 0 | 0 | 0 | 2 |
| `crm.evidence_sources` | 10 | 1 | 0 | 0 | 0 | 2 |
| `crm.pipeline_stages` | 10 | 1 | 0 | 0 | 0 | 2 |
| `crm.website_pricing_addons` | 10 | 0 | 0 | 0 | 9 | 1 |
| `crm.api_tokens` | 9 | 1 | 0 | 0 | 0 | 2 |
| `crm.assistant_eval_runs` | 9 | 2 | 0 | 0 | 0 | 2 |
| `crm.assistant_skill_versions` | 9 | 2 | 0 | 1 | 0 | 2 |
| `crm.channel_handoffs` | 9 | 3 | 1 | 0 | 0 | 2 |
| `crm.chatbot_decisions` | 9 | 2 | 2 | 0 | 2 | 2 |
| `crm.competitor_company_links` | 9 | 3 | 0 | 0 | 0 | 3 |
| `crm.sectors` | 9 | 1 | 0 | 0 | 0 | 2 |
| `crm.assistant_settings` | 8 | 2 | 0 | 0 | 0 | 1 |
| `crm.sources` | 8 | 1 | 0 | 0 | 0 | 2 |
| `crm.website_pricing_plans` | 8 | 0 | 0 | 0 | 8 | 1 |
| `crm.channel_feed_nights` | 7 | 3 | 1 | 0 | 1 | 2 |
| `crm.chatbot_answers` | 7 | 1 | 1 | 1 | 3 | 2 |
| `crm.chatbots` | 7 | 1 | 1 | 3 | 3 | 5 |
| `crm.competitor_evidence_links` | 7 | 2 | 0 | 0 | 0 | 3 |
| `crm.saved_views` | 7 | 1 | 0 | 0 | 0 | 2 |
| `crm.social_data_deletion_requests` | 7 | 0 | 0 | 1 | 1 | 4 |
| `crm.social_oauth_states` | 7 | 1 | 0 | 0 | 1 | 3 |
| `crm.tags` | 7 | 1 | 0 | 0 | 0 | 2 |
| `crm.website_pricing_addon_history` | 7 | 1 | 0 | 0 | 1 | 1 |
| `crm.website_pricing_history` | 7 | 1 | 0 | 0 | 1 | 1 |
| `crm.email_domain_state` | 6 | 1 | 0 | 0 | 0 | 1 |
| `crm.icp_profiles` | 6 | 1 | 0 | 0 | 0 | 2 |
| `crm.mapping_templates` | 6 | 1 | 0 | 0 | 0 | 2 |
| `crm.api_rate_limits` | 5 | 0 | 0 | 0 | 2 | 1 |
| `crm.chatbot_staff_sends` | 5 | 1 | 1 | 0 | 1 | 1 |
| `crm.email_suppressions` | 5 | 1 | 0 | 0 | 1 | 1 |
| `crm.users` | 5 | 0 | 0 | 0 | 0 | 1 |
| `crm.schema_migrations` | 3 | 0 | 0 | 0 | 0 | 1 |
| `crm.skill_profiles` | 3 | 1 | 0 | 0 | 0 | 1 |

## What the matrix shows

- `crm.companies` carries 11 indexes and 35 columns: it is the widest and most-indexed table, which matches it being the hot path in `database-performance`.
- 21 composite foreign keys cover campaigns, jobs, social and channel children. Everything else that crosses tables is either a plain `id` reference or an application-level relationship validated in `api/_lib/db.ts` `WRITE_RELATIONSHIPS`.
- Four tables carry `is_deleted` (`companies`, `competitors`, `contacts`, `opportunities`); the rest are deleted through their domain handler or not at all.
- Every table is trigger-free except the workflow definition tables added by `0036`: `crm.workflow_template_versions` carries `workflow_template_versions_immutable`, and `crm.workflow_stage_definitions` and `crm.workflow_transition_rules` carry `workflow_stage_definitions_draft_only` and `workflow_transition_rules_draft_only`. The two functions behind them, `crm.prevent_published_workflow_version_mutation()` and `crm.require_draft_workflow_definition()`, are the only stored functions in `crm`. They exist so a published version, which is the exact contract its running instances were started from, cannot be edited or deleted by any writer; decision D-009 records why this one case left the zero-trigger rule. There are no GIN or BRIN indexes, so JSONB and array columns have no index serving them today.
