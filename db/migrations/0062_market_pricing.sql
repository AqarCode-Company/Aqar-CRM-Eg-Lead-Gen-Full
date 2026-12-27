-- Prices that can be compared, packages that bundle services, and offers that end.
--
-- A competitor's price is one row per competitor today, with every package in one sentence, no unit
-- and no service it is for, so two prices for the same thing cannot be set side by side. Our own
-- bundles and dated offers have nowhere to live: the five discounts sit in a file in the code with no
-- start or end, and a proposal records a discount amount without saying which offer it was.
--
--   * `crm.competitor_pricing_observations` gains the market system a price is for, its unit, the
--     regular price an offer is cut from, the last day of that offer, and the exchange rate a foreign
--     price was converted at, with its date. One row is one package of one competitor.
--   * `crm.price_packages` is a bundle we sell in one market: a published plan and add-ons for one
--     price, below what they cost one by one, never below its floor.
--   * `crm.price_promotions` is an offer with a first and a last day, a percentage or an amount, for a
--     market or a package, with an optional cap on how many clients take it.
--   * `crm.commercial_proposals` names the package and the offer it was priced with.
--
-- Every relation is through (workspace_id, id), so no row can point at another workspace's. The price
-- list has no workspace, so a plan is reached by its own key; add-on ids in a package are checked in
-- the API, because a foreign key cannot reach into an array. That a package is not sold below the sum
-- of its floors, and that two offers together stay within the published maximum, are API rules too.
--
-- Additive: two new tables, and nullable columns on two that hold tens of rows.
-- Rollback: 0062_market_pricing.down.sql.

alter table crm.competitor_pricing_observations add column if not exists system_id text;
alter table crm.competitor_pricing_observations add column if not exists price_unit text;
alter table crm.competitor_pricing_observations add column if not exists regular_amount numeric(14, 2);
alter table crm.competitor_pricing_observations add column if not exists offer_ends_on date;
alter table crm.competitor_pricing_observations add column if not exists fx_rate_egp numeric(12, 4);
alter table crm.competitor_pricing_observations add column if not exists fx_on date;

create unique index if not exists competitor_pricing_workspace_id_id_uidx
  on crm.competitor_pricing_observations (workspace_id, id);

alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_workspace_system_fk;
alter table crm.competitor_pricing_observations add constraint competitor_pricing_workspace_system_fk
  foreign key (workspace_id, system_id) references crm.market_systems (workspace_id, id) not valid;
alter table crm.competitor_pricing_observations validate constraint competitor_pricing_workspace_system_fk;

-- `free` and `on_request` carry no amount; `percent_of_booking` carries a percentage in amount_min.
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_unit_ck;
alter table crm.competitor_pricing_observations add constraint competitor_pricing_unit_ck
  check (price_unit is null or price_unit in
    ('one_time', 'monthly', 'yearly', 'per_booking', 'percent_of_booking', 'free', 'on_request')) not valid;
alter table crm.competitor_pricing_observations validate constraint competitor_pricing_unit_ck;

alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_amounts_ck;
alter table crm.competitor_pricing_observations add constraint competitor_pricing_amounts_ck
  check ((amount_min is null or amount_min >= 0)
     and (amount_max is null or amount_max >= 0)
     and (amount_min is null or amount_max is null or amount_min <= amount_max)
     and (regular_amount is null or regular_amount > 0)
     and (regular_amount is null or amount_min is null or regular_amount >= amount_min)) not valid;
alter table crm.competitor_pricing_observations validate constraint competitor_pricing_amounts_ck;

-- An offer's last day only means something next to the regular price it is cut from.
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_offer_ck;
alter table crm.competitor_pricing_observations add constraint competitor_pricing_offer_ck
  check (offer_ends_on is null or regular_amount is not null) not valid;
alter table crm.competitor_pricing_observations validate constraint competitor_pricing_offer_ck;

-- A converted price says at what rate and on what day; a price in pounds needs neither.
alter table crm.competitor_pricing_observations drop constraint if exists competitor_pricing_fx_ck;
alter table crm.competitor_pricing_observations add constraint competitor_pricing_fx_ck
  check ((fx_rate_egp is null and fx_on is null) or (fx_rate_egp > 0 and fx_on is not null)) not valid;
alter table crm.competitor_pricing_observations validate constraint competitor_pricing_fx_ck;

create index if not exists competitor_pricing_ws_system_idx
  on crm.competitor_pricing_observations (workspace_id, system_id);

create table if not exists crm.price_packages (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  sector_id     text not null,
  code          text not null,
  name_ar       text not null,
  name_en       text not null,
  summary_ar    text not null default '',
  plan_id       text references crm.website_pricing_plans(id),
  addon_ids     text[] not null default '{}',
  price_egp     integer not null,
  floor_egp     integer not null,
  delivery_days integer not null,
  position      integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint price_packages_name_ck
    check (char_length(btrim(name_ar)) between 1 and 120 and char_length(btrim(name_en)) between 1 and 120),
  constraint price_packages_code_ck check (code ~ '^[a-z0-9][a-z0-9_-]{0,47}$'),
  constraint price_packages_money_ck
    check (price_egp between 1 and 100000000 and floor_egp between 1 and price_egp),
  constraint price_packages_days_ck check (delivery_days between 1 and 365),
  constraint price_packages_contents_ck check (plan_id is not null or cardinality(addon_ids) > 0),
  constraint price_packages_addons_ck check (cardinality(addon_ids) <= 20),
  constraint price_packages_workspace_sector_fk
    foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id)
);
create unique index if not exists price_packages_workspace_id_id_uidx on crm.price_packages (workspace_id, id);
create unique index if not exists price_packages_ws_sector_code_uidx on crm.price_packages (workspace_id, sector_id, code);

create table if not exists crm.price_promotions (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  sector_id     text,
  package_id    text,
  code          text not null,
  name_ar       text not null,
  kind          text not null,
  value         numeric(12, 2) not null,
  starts_on     date not null,
  ends_on       date not null,
  max_uses      integer,
  conditions_ar text[] not null default '{}',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint price_promotions_name_ck check (char_length(btrim(name_ar)) between 1 and 120),
  constraint price_promotions_code_ck check (code ~ '^[a-z0-9][a-z0-9_-]{0,47}$'),
  constraint price_promotions_kind_ck check (kind in ('percent', 'amount')),
  constraint price_promotions_value_ck
    check (value > 0 and (kind <> 'percent' or value <= 100) and value <= 100000000),
  constraint price_promotions_dates_ck check (ends_on >= starts_on),
  constraint price_promotions_uses_ck check (max_uses is null or max_uses between 1 and 10000),
  constraint price_promotions_conditions_ck check (cardinality(conditions_ar) <= 10),
  constraint price_promotions_workspace_sector_fk
    foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id),
  constraint price_promotions_workspace_package_fk
    foreign key (workspace_id, package_id) references crm.price_packages (workspace_id, id)
);
create unique index if not exists price_promotions_workspace_id_id_uidx on crm.price_promotions (workspace_id, id);
create unique index if not exists price_promotions_ws_code_uidx on crm.price_promotions (workspace_id, code);
create index if not exists price_promotions_ws_window_idx on crm.price_promotions (workspace_id, starts_on, ends_on);

alter table crm.commercial_proposals add column if not exists package_id text;
alter table crm.commercial_proposals add column if not exists promotion_id text;

alter table crm.commercial_proposals drop constraint if exists commercial_proposals_workspace_package_fk;
alter table crm.commercial_proposals add constraint commercial_proposals_workspace_package_fk
  foreign key (workspace_id, package_id) references crm.price_packages (workspace_id, id) not valid;
alter table crm.commercial_proposals validate constraint commercial_proposals_workspace_package_fk;

alter table crm.commercial_proposals drop constraint if exists commercial_proposals_workspace_promotion_fk;
alter table crm.commercial_proposals add constraint commercial_proposals_workspace_promotion_fk
  foreign key (workspace_id, promotion_id) references crm.price_promotions (workspace_id, id) not valid;
alter table crm.commercial_proposals validate constraint commercial_proposals_workspace_promotion_fk;

create index if not exists commercial_proposals_ws_package_idx on crm.commercial_proposals (workspace_id, package_id);
create index if not exists commercial_proposals_ws_promotion_idx on crm.commercial_proposals (workspace_id, promotion_id);
