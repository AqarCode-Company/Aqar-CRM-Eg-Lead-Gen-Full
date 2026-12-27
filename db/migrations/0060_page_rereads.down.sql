-- Rollback of 0060_page_rereads.sql.
--
-- Destroys the record of what each cited page showed and which pages changed. The prices and the
-- sources themselves stay, and the nightly job fills the columns again if 0060 is applied later.
-- Run it with `psql -1 -v ON_ERROR_STOP=1`: the file opens no transaction.

alter table crm.evidence_sources drop column if exists page_error;
alter table crm.evidence_sources drop column if exists page_changed_at;
alter table crm.evidence_sources drop column if exists page_checked_at;
alter table crm.evidence_sources drop column if exists page_figures_now;
alter table crm.evidence_sources drop column if exists page_figures;

alter table crm.competitor_pricing_observations drop column if exists page_error;
alter table crm.competitor_pricing_observations drop column if exists page_changed_at;
alter table crm.competitor_pricing_observations drop column if exists page_checked_at;
alter table crm.competitor_pricing_observations drop column if exists page_figures_now;
alter table crm.competitor_pricing_observations drop column if exists page_figures;
