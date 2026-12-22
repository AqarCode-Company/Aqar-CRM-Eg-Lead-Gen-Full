-- 0037_workspace_qualified_competitor_fks.down.sql
-- Drop the tenant-qualified references and the unique indexes they depend on.

alter table crm.competitor_services
  drop constraint if exists competitor_services_workspace_competitor_fk;
alter table crm.competitor_market_presence
  drop constraint if exists competitor_market_presence_workspace_competitor_fk;
alter table crm.competitor_digital_presence
  drop constraint if exists competitor_digital_presence_workspace_competitor_fk;
alter table crm.competitor_tech_claims
  drop constraint if exists competitor_tech_claims_workspace_competitor_fk;
alter table crm.competitor_pricing_observations
  drop constraint if exists competitor_pricing_observations_workspace_competitor_fk;
alter table crm.competitor_pricing_observations
  drop constraint if exists competitor_pricing_observations_workspace_service_fk;
alter table crm.competitor_reviews
  drop constraint if exists competitor_reviews_workspace_competitor_fk;
alter table crm.competitor_company_links
  drop constraint if exists competitor_company_links_workspace_competitor_fk;
alter table crm.competitor_findings
  drop constraint if exists competitor_findings_workspace_competitor_fk;
alter table crm.competitor_evidence_links
  drop constraint if exists competitor_evidence_links_workspace_source_fk;
alter table crm.market_needs
  drop constraint if exists market_needs_workspace_source_fk;
alter table crm.market_pains
  drop constraint if exists market_pains_workspace_source_fk;

drop index if exists crm.evidence_sources_workspace_id_id_uidx;
drop index if exists crm.competitor_services_workspace_id_id_uidx;
drop index if exists crm.competitors_workspace_id_id_uidx;
