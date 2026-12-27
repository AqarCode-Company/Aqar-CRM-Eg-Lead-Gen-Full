-- The systems a market runs on, and what each one is tied to.
--
-- The workspace holds what hotels complain about, what they ask for, who competes for them and what
-- we sell, but nothing joins these: a pain names no market, no system that solves it and no service
-- of ours. This adds the row they all meet at.
--
--   * `crm.market_systems` is a system a market needs, such as a booking engine or a channel manager,
--     filed under a row of the market tree. `stance` says whether we build it, connect to someone
--     else's, or leave it for later. `plan_id` or `addon_id` is the service of ours that delivers it,
--     in the published price list. `capability` is the competitor capability that matches it, so who
--     offers it is counted from the competitors and never typed here.
--   * `crm.market_pains` and `crm.market_needs` name their market and the main system that answers
--     them. A pain also says how much it hurts and how common it is, from 1 to 5, and how it shows on
--     a client: `client_signal` for one the records can count, `how_to_spot` for one a person asks about.
--   * `crm.market_updates` is a dated change in the market: a law, a technology, a price.
--   * `crm.company_pains` is a pain found at one client, suspected or confirmed, so how common a pain
--     is can be corrected by what clients say.
--
-- Every relation is through (workspace_id, id), so no row can point at another workspace's. The price
-- list has no workspace, so it is reached by its own key. That a system belongs to the market of the
-- pain filed under it is checked in the API: a foreign key cannot say it across the levels of the tree.
--
-- Additive: three new tables, and nullable columns on two that hold tens of rows.
-- Rollback: 0061_market_systems.down.sql.

create table if not exists crm.market_systems (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  sector_id    text not null,
  code         text not null,
  name_ar      text not null,
  name_en      text not null,
  category     text not null,
  summary      text not null default '',
  stance       text not null default 'later',
  plan_id      text references crm.website_pricing_plans(id),
  addon_id     text references crm.website_pricing_addons(id),
  capability   text,
  position     integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint market_systems_name_ck
    check (char_length(btrim(name_ar)) between 1 and 120 and char_length(btrim(name_en)) between 1 and 120),
  constraint market_systems_category_ck
    check (category in ('direct_sales', 'messaging', 'channels', 'operations', 'compliance', 'visibility', 'decisions')),
  constraint market_systems_stance_ck check (stance in ('build', 'connect', 'later')),
  constraint market_systems_one_service_ck check (plan_id is null or addon_id is null),
  constraint market_systems_workspace_sector_fk
    foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id)
);
create unique index if not exists market_systems_workspace_id_id_uidx on crm.market_systems (workspace_id, id);
create unique index if not exists market_systems_ws_sector_code_uidx on crm.market_systems (workspace_id, sector_id, code);

create unique index if not exists market_pains_workspace_id_id_uidx on crm.market_pains (workspace_id, id);

alter table crm.market_pains add column if not exists sector_id text;
alter table crm.market_pains add column if not exists system_id text;
alter table crm.market_pains add column if not exists impact smallint;
alter table crm.market_pains add column if not exists spread smallint;
alter table crm.market_pains add column if not exists client_signal text;
alter table crm.market_pains add column if not exists how_to_spot text;

alter table crm.market_pains drop constraint if exists market_pains_size_ck;
alter table crm.market_pains add constraint market_pains_size_ck
  check ((impact is null or impact between 1 and 5) and (spread is null or spread between 1 and 5)) not valid;
alter table crm.market_pains validate constraint market_pains_size_ck;

-- `needs_site` is a client with no website, a platform page only, or an outdated one.
alter table crm.market_pains drop constraint if exists market_pains_signal_ck;
alter table crm.market_pains add constraint market_pains_signal_ck
  check (client_signal is null or client_signal in ('needs_site', 'platform_only')) not valid;
alter table crm.market_pains validate constraint market_pains_signal_ck;

alter table crm.market_pains drop constraint if exists market_pains_workspace_sector_fk;
alter table crm.market_pains add constraint market_pains_workspace_sector_fk
  foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id) not valid;
alter table crm.market_pains validate constraint market_pains_workspace_sector_fk;

alter table crm.market_pains drop constraint if exists market_pains_workspace_system_fk;
alter table crm.market_pains add constraint market_pains_workspace_system_fk
  foreign key (workspace_id, system_id) references crm.market_systems (workspace_id, id) not valid;
alter table crm.market_pains validate constraint market_pains_workspace_system_fk;

create index if not exists market_pains_ws_sector_idx on crm.market_pains (workspace_id, sector_id);
create index if not exists market_pains_ws_system_idx on crm.market_pains (workspace_id, system_id);

alter table crm.market_needs add column if not exists sector_id text;
alter table crm.market_needs add column if not exists system_id text;

alter table crm.market_needs drop constraint if exists market_needs_workspace_sector_fk;
alter table crm.market_needs add constraint market_needs_workspace_sector_fk
  foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id) not valid;
alter table crm.market_needs validate constraint market_needs_workspace_sector_fk;

alter table crm.market_needs drop constraint if exists market_needs_workspace_system_fk;
alter table crm.market_needs add constraint market_needs_workspace_system_fk
  foreign key (workspace_id, system_id) references crm.market_systems (workspace_id, id) not valid;
alter table crm.market_needs validate constraint market_needs_workspace_system_fk;

create index if not exists market_needs_ws_sector_idx on crm.market_needs (workspace_id, sector_id);
create index if not exists market_needs_ws_system_idx on crm.market_needs (workspace_id, system_id);

create table if not exists crm.market_updates (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  sector_id    text not null,
  system_id    text,
  kind         text not null,
  title        text not null,
  effect       text not null default '',
  effective_on date,
  deadline_on  date,
  source_id    text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint market_updates_title_ck check (char_length(btrim(title)) between 1 and 300),
  constraint market_updates_kind_ck check (kind in ('law', 'technology', 'price', 'demand')),
  constraint market_updates_dates_ck
    check (effective_on is null or deadline_on is null or deadline_on >= effective_on),
  constraint market_updates_workspace_sector_fk
    foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id),
  constraint market_updates_workspace_system_fk
    foreign key (workspace_id, system_id) references crm.market_systems (workspace_id, id),
  constraint market_updates_workspace_source_fk
    foreign key (workspace_id, source_id) references crm.evidence_sources (workspace_id, id)
);
create index if not exists market_updates_ws_sector_idx on crm.market_updates (workspace_id, sector_id);
create index if not exists market_updates_ws_system_idx on crm.market_updates (workspace_id, system_id);
create index if not exists market_updates_ws_source_idx on crm.market_updates (workspace_id, source_id);

create table if not exists crm.company_pains (
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  company_id   text not null,
  pain_id      text not null,
  state        text not null,
  note         text not null default '',
  recorded_by  text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint company_pains_pk primary key (workspace_id, company_id, pain_id),
  constraint company_pains_state_ck check (state in ('suspected', 'confirmed', 'denied')),
  constraint company_pains_workspace_company_fk
    foreign key (workspace_id, company_id) references crm.companies (workspace_id, id) on delete cascade,
  constraint company_pains_workspace_pain_fk
    foreign key (workspace_id, pain_id) references crm.market_pains (workspace_id, id) on delete cascade
);
create index if not exists company_pains_ws_pain_idx on crm.company_pains (workspace_id, pain_id, state);
