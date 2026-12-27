-- What a cited page said the last time it was read.
--
-- A competitor's price and a source are read once, by hand, and then grow old without anyone noticing.
-- The nightly job opens their pages again. It never changes a price: it keeps the figures the page
-- shows (amounts and percentages), compares them with the figures it showed when a person last looked,
-- and marks the record when they differ.
--
--   * `page_figures` is the page as a person last accepted it, `page_figures_now` as last read.
--   * `page_changed_at` is set when the two differ, and cleared when a person reviews the change or
--     the page goes back to what it was.
--   * `page_error` says why the last read failed: gone, refused by robots.txt, no answer.
--
-- The page text itself is not stored. Every column is nullable, so existing rows stay as they are and
-- the code already deployed keeps working. No index: the job reads the few rows a night that are due,
-- from tables that hold hundreds.
-- Rollback: 0060_page_rereads.down.sql.

alter table crm.competitor_pricing_observations add column if not exists page_figures text[];
alter table crm.competitor_pricing_observations add column if not exists page_figures_now text[];
alter table crm.competitor_pricing_observations add column if not exists page_checked_at timestamptz;
alter table crm.competitor_pricing_observations add column if not exists page_changed_at timestamptz;
alter table crm.competitor_pricing_observations add column if not exists page_error text;

alter table crm.evidence_sources add column if not exists page_figures text[];
alter table crm.evidence_sources add column if not exists page_figures_now text[];
alter table crm.evidence_sources add column if not exists page_checked_at timestamptz;
alter table crm.evidence_sources add column if not exists page_changed_at timestamptz;
alter table crm.evidence_sources add column if not exists page_error text;
