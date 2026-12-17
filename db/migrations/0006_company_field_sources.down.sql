-- Rollback for 0006. Loses the source history for every applied enrichment.
drop table if exists crm.company_field_sources;
