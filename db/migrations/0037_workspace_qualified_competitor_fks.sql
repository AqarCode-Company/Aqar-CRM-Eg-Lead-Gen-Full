-- 0037_workspace_qualified_competitor_fks.sql
-- Tenant-qualify the competitor and evidence references.
--
-- `0001` created the competitor tables with single-column references: `competitor_services.competitor_id`
-- points at `crm.competitors (id)` and says nothing about the workspace. Parent ids are globally unique,
-- so a row cannot point at a competitor that does not exist - but it can point at one that belongs to
-- another workspace, and PostgreSQL will accept it. Only the application's relationship check stops
-- that today (`INVALID_RELATIONSHIP` in the write path), so any path that reaches the table without it
-- crosses the tenant boundary silently.
--
-- `0016`, `0018` and `0025` established the answer for every newer table: a composite foreign key on
-- `(workspace_id, <parent>_id)` against a unique `(workspace_id, id)` index. This applies the same rule
-- to the competitor family, which predates it.
--
-- The constraints are NOT VALID on purpose, as in `0025`: existing rows are not scanned or rejected
-- during deployment, and new inserts and updates are enforced immediately. Historical validation is a
-- separate gated operation after a read-only audit, because production may already hold a cross-tenant
-- row and this migration must not fail on it.
--
-- Rollback: 0037_workspace_qualified_competitor_fks.down.sql.

create unique index if not exists competitors_workspace_id_id_uidx
  on crm.competitors (workspace_id, id);
create unique index if not exists competitor_services_workspace_id_id_uidx
  on crm.competitor_services (workspace_id, id);
create unique index if not exists evidence_sources_workspace_id_id_uidx
  on crm.evidence_sources (workspace_id, id);

alter table crm.competitor_services
  add constraint competitor_services_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_market_presence
  add constraint competitor_market_presence_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_digital_presence
  add constraint competitor_digital_presence_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_tech_claims
  add constraint competitor_tech_claims_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_pricing_observations
  add constraint competitor_pricing_observations_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_pricing_observations
  add constraint competitor_pricing_observations_workspace_service_fk
  foreign key (workspace_id, service_id)
  references crm.competitor_services (workspace_id, id)
  on delete set null (service_id)
  not valid;

alter table crm.competitor_reviews
  add constraint competitor_reviews_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_company_links
  add constraint competitor_company_links_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.competitor_findings
  add constraint competitor_findings_workspace_competitor_fk
  foreign key (workspace_id, competitor_id)
  references crm.competitors (workspace_id, id)
  on delete set null (competitor_id)
  not valid;

alter table crm.competitor_evidence_links
  add constraint competitor_evidence_links_workspace_source_fk
  foreign key (workspace_id, source_id)
  references crm.evidence_sources (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.market_needs
  add constraint market_needs_workspace_source_fk
  foreign key (workspace_id, source_id)
  references crm.evidence_sources (workspace_id, id)
  on delete set null (source_id)
  not valid;

alter table crm.market_pains
  add constraint market_pains_workspace_source_fk
  foreign key (workspace_id, source_id)
  references crm.evidence_sources (workspace_id, id)
  on delete set null (source_id)
  not valid;
