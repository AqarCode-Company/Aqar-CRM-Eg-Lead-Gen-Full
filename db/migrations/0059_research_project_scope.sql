-- The market and the place a research project is about.
--
-- A project said what was asked and what was found, and nothing said which market it studied or where.
-- The header already picks one market and one place (D-024); a project now stores the same choice, so
-- Market Research can list the studies of hotels in the south, and a study can name its clients.
--
--   * `sector_id` is any row of the market tree: a business, a niche or a type.
--   * `region_id` is the deepest region chosen, and `direction` a cut of the country. A region already
--     has its direction through its governorate, so a project holds one or the other.
--   * `country_id` is filled whenever a place is.
--
-- Every column is nullable, so existing projects stay as they are and the code already deployed keeps
-- working. The region and the country are reached through (workspace_id, id), which needs a unique key
-- on both parents; `id` is already their primary key, so no existing row can conflict.
-- That the region belongs to the country is checked in api/_lib/research.ts.
-- Rollback: 0059_research_project_scope.down.sql.

create unique index if not exists countries_workspace_id_id_uidx on crm.countries (workspace_id, id);
create unique index if not exists regions_workspace_id_id_uidx on crm.regions (workspace_id, id);

alter table crm.research_projects add column if not exists sector_id text;
alter table crm.research_projects add column if not exists country_id text;
alter table crm.research_projects add column if not exists direction text;
alter table crm.research_projects add column if not exists region_id text;

alter table crm.research_projects drop constraint if exists research_projects_place_ck;
alter table crm.research_projects add constraint research_projects_place_ck
  check (
    (direction is null or direction in ('north', 'east', 'south', 'west', 'center'))
    and (direction is null or region_id is null)
    and (country_id is not null or (direction is null and region_id is null))
  ) not valid;
alter table crm.research_projects validate constraint research_projects_place_ck;

-- A market or a place that is in use cannot be deleted from under a study; switching it off is the way.
alter table crm.research_projects drop constraint if exists research_projects_workspace_sector_fk;
alter table crm.research_projects add constraint research_projects_workspace_sector_fk
  foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id) not valid;
alter table crm.research_projects validate constraint research_projects_workspace_sector_fk;

alter table crm.research_projects drop constraint if exists research_projects_workspace_country_fk;
alter table crm.research_projects add constraint research_projects_workspace_country_fk
  foreign key (workspace_id, country_id) references crm.countries (workspace_id, id) not valid;
alter table crm.research_projects validate constraint research_projects_workspace_country_fk;

alter table crm.research_projects drop constraint if exists research_projects_workspace_region_fk;
alter table crm.research_projects add constraint research_projects_workspace_region_fk
  foreign key (workspace_id, region_id) references crm.regions (workspace_id, id) not valid;
alter table crm.research_projects validate constraint research_projects_workspace_region_fk;

create index if not exists research_projects_ws_sector_idx on crm.research_projects (workspace_id, sector_id);
create index if not exists research_projects_ws_country_idx on crm.research_projects (workspace_id, country_id);
create index if not exists research_projects_ws_region_idx on crm.research_projects (workspace_id, region_id);
