-- Rollback of 0061_market_systems.sql.
--
-- Destructive: the systems, the dated changes, and the pains recorded at clients go, and the pains and
-- needs lose their market, their system and their size. The pains and the needs themselves stay. It
-- refuses while a client has a recorded pain, because that came from a conversation and is written
-- nowhere else.
-- Run it with `psql -1 -v ON_ERROR_STOP=1`: the file opens no transaction.
do $$
begin
  if exists (select 1 from crm.company_pains) then
    raise exception 'crm.company_pains has rows; export or delete them before rolling 0061 back';
  end if;
end $$;

drop table if exists crm.company_pains;
drop table if exists crm.market_updates;

drop index if exists crm.market_needs_ws_system_idx;
drop index if exists crm.market_needs_ws_sector_idx;
alter table crm.market_needs drop constraint if exists market_needs_workspace_system_fk;
alter table crm.market_needs drop constraint if exists market_needs_workspace_sector_fk;
alter table crm.market_needs drop column if exists system_id;
alter table crm.market_needs drop column if exists sector_id;

drop index if exists crm.market_pains_ws_system_idx;
drop index if exists crm.market_pains_ws_sector_idx;
alter table crm.market_pains drop constraint if exists market_pains_workspace_system_fk;
alter table crm.market_pains drop constraint if exists market_pains_workspace_sector_fk;
alter table crm.market_pains drop constraint if exists market_pains_signal_ck;
alter table crm.market_pains drop constraint if exists market_pains_size_ck;
alter table crm.market_pains drop column if exists how_to_spot;
alter table crm.market_pains drop column if exists client_signal;
alter table crm.market_pains drop column if exists spread;
alter table crm.market_pains drop column if exists impact;
alter table crm.market_pains drop column if exists system_id;
alter table crm.market_pains drop column if exists sector_id;
drop index if exists crm.market_pains_workspace_id_id_uidx;

drop table if exists crm.market_systems;
