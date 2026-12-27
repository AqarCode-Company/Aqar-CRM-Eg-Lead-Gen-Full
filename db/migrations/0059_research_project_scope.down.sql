-- Rollback of 0059_research_project_scope.sql.
--
-- Destroys the market and the place of every research project. It refuses while a project names one.
-- Run it with `psql -1 -v ON_ERROR_STOP=1`: the file opens no transaction, and only inside one does the
-- refusal undo everything. The projects themselves stay.

do $$
begin
  if exists (select 1 from crm.research_projects where sector_id is not null or country_id is not null) then
    raise exception 'research projects name a market or a place; clear them before rolling 0059 back';
  end if;
end $$;

alter table crm.research_projects drop constraint if exists research_projects_workspace_region_fk;
alter table crm.research_projects drop constraint if exists research_projects_workspace_country_fk;
alter table crm.research_projects drop constraint if exists research_projects_workspace_sector_fk;
alter table crm.research_projects drop constraint if exists research_projects_place_ck;
alter table crm.research_projects drop column if exists region_id;
alter table crm.research_projects drop column if exists direction;
alter table crm.research_projects drop column if exists country_id;
alter table crm.research_projects drop column if exists sector_id;

drop index if exists crm.regions_workspace_id_id_uidx;
drop index if exists crm.countries_workspace_id_id_uidx;

