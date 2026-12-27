-- Rollback of 0062_market_pricing.sql.
--
-- Destructive: the packages and the dated offers go, proposals forget which ones they were priced
-- with, and competitor prices lose their system, unit, regular price, offer end and exchange rate.
-- The prices themselves stay. It refuses while a proposal names a package or an offer, because that
-- link is what a client was quoted and is written nowhere else.
-- Run it with `psql -1 -v ON_ERROR_STOP=1`: the file opens no transaction.
do $$
begin
  if exists (select 1 from crm.commercial_proposals where package_id is not null or promotion_id is not null) then
    raise exception 'a proposal names a package or an offer; clear those links before rolling 0062 back';
  end if;
end $$;

drop index if exists crm.commercial_proposals_ws_promotion_idx;
drop index if exists crm.commercial_proposals_ws_package_idx;
alter table crm.commercial_proposals drop constraint if exists commercial_proposals_workspace_promotion_fk;
alter table crm.commercial_proposals drop constraint if exists commercial_proposals_workspace_package_fk;
alter table crm.commercial_proposals drop column if exists promotion_id;
alter table crm.commercial_proposals drop column if exists package_id;

drop table if exists crm.price_promotions;
drop table if exists crm.price_packages;

drop index if exists crm.competitor_pricing_ws_system_idx;
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_fx_ck;
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_offer_ck;
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_amounts_ck;
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_unit_ck;
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_workspace_system_fk;
drop index if exists crm.competitor_pricing_workspace_id_id_uidx;
alter table crm.competitor_pricing_observations drop column if exists fx_on;
alter table crm.competitor_pricing_observations drop column if exists fx_rate_egp;
alter table crm.competitor_pricing_observations drop column if exists offer_ends_on;
alter table crm.competitor_pricing_observations drop column if exists regular_amount;
alter table crm.competitor_pricing_observations drop column if exists price_unit;
alter table crm.competitor_pricing_observations drop column if exists system_id;
