-- Rollback of 0057_market_and_place_levels.sql.
--
-- Destroys the businesses and niches somebody created and the direction of every governorate. It
-- refuses while a business or a niche exists, because without its level such a row would come back as
-- one more flat sector in every list. The refusal is inside the transaction, so nothing after it runs
-- even from a client that carries on past an error. Types stay, and every record that points at one is
-- unaffected.

begin;

do $$
begin
  if exists (select 1 from crm.sectors where level <> 'type') then
    raise exception 'crm.sectors holds businesses or niches; remove them before rolling 0057 back';
  end if;
end $$;

alter table crm.regions drop constraint if exists regions_direction_check;
alter table crm.regions drop column if exists direction;

alter table crm.sectors drop constraint if exists sectors_workspace_parent_fk;
alter table crm.sectors drop constraint if exists sectors_parent_check;
alter table crm.sectors drop constraint if exists sectors_level_check;
alter table crm.sectors drop column if exists parent_id;
alter table crm.sectors drop column if exists level;

commit;
