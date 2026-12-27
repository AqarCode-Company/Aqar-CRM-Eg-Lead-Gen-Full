-- One market tree and one place tree, on the tables that already hold them.
--
-- The owner's work starts by choosing a business, then a niche inside it, then a type, and then a
-- place: country, direction, governorate, city or markaz, village or block. `crm.sectors` was a flat
-- list, which is the last of the three market levels, and `crm.regions` had every place level except
-- the direction.
--
-- Market. A sector says which level it is and which row it sits under. Every existing row is a `type`
-- with no parent, so each company, opportunity, stage and idea keeps the sector it has, and a type can
-- wait outside a niche until somebody files it. No second taxonomy is created: the ownership matrix
-- gives the industry taxonomy to `crm.sectors`.
--
-- Place. The direction is a property of a governorate, not a new level of rows: the region chain
-- (governorate, city, area) and every column that points into it stay exactly as they are. `center` is
-- there for a country whose own division has one. `area` is the village or the block.
--
-- The parent has to be in the same workspace, which the composite key enforces. That a type sits under
-- a niche and a niche under a business is checked in `api/_lib/db.ts`, beside the region chain.
--
-- Every new column is nullable or has a default, so the code already deployed keeps working.
-- Rollback: 0057_market_and_place_levels.down.sql.

alter table crm.sectors add column if not exists level text not null default 'type';
alter table crm.sectors add column if not exists parent_id text;

alter table crm.sectors drop constraint if exists sectors_level_check;
alter table crm.sectors add constraint sectors_level_check
  check (level in ('business', 'niche', 'type')) not valid;
alter table crm.sectors validate constraint sectors_level_check;

-- A business has nothing above it, a niche always does, and nothing sits under itself.
alter table crm.sectors drop constraint if exists sectors_parent_check;
alter table crm.sectors add constraint sectors_parent_check
  check (
    (level <> 'business' or parent_id is null)
    and (level <> 'niche' or parent_id is not null)
    and parent_id is distinct from id
  ) not valid;
alter table crm.sectors validate constraint sectors_parent_check;

alter table crm.sectors drop constraint if exists sectors_workspace_parent_fk;
alter table crm.sectors add constraint sectors_workspace_parent_fk
  foreign key (workspace_id, parent_id) references crm.sectors (workspace_id, id) not valid;
alter table crm.sectors validate constraint sectors_workspace_parent_fk;

alter table crm.regions add column if not exists direction text;

alter table crm.regions drop constraint if exists regions_direction_check;
alter table crm.regions add constraint regions_direction_check
  check (
    direction is null
    or (level = 'governorate' and direction in ('north', 'east', 'south', 'west', 'center'))
  ) not valid;
alter table crm.regions validate constraint regions_direction_check;
