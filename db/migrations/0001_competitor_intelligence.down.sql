-- 0001_competitor_intelligence.down.sql
--
-- Rollback for 0001_competitor_intelligence.sql. Not run automatically; run it by hand only when
-- the module has to be removed.
--
-- What it does:
--   * drops the competitor tables in dependency order;
--   * drops the two additive columns on the import tables. Dropping them destroys competitor
--     import history, so back the rows up first (see the select at the bottom);
--   * leaves crm.companies, crm.contacts, crm.opportunities and crm.activities untouched.
--
-- Before running, copy anything worth keeping:
--   create table crm.competitors_backup as select * from crm.competitors;
--   create table crm.competitor_findings_backup as select * from crm.competitor_findings;
--   create table crm.import_batches_backup as select * from crm.import_batches where entity_type <> 'company';

begin;

drop table if exists crm.competitor_findings;
drop table if exists crm.market_pains;
drop table if exists crm.market_needs;
drop table if exists crm.competitor_company_links;
drop table if exists crm.competitor_evidence_links;
drop table if exists crm.evidence_sources;
drop table if exists crm.competitor_reviews;
drop table if exists crm.competitor_pricing_observations;
drop table if exists crm.competitor_tech_claims;
drop table if exists crm.competitor_digital_presence;
drop table if exists crm.competitor_market_presence;
drop table if exists crm.competitor_services;
drop table if exists crm.competitors;

drop index if exists crm.import_batches_ws_entity_idx;
alter table crm.import_rows    drop column if exists entity_type;
alter table crm.import_batches drop column if exists entity_type;

delete from crm.schema_migrations where version = '0001_competitor_intelligence';

commit;
