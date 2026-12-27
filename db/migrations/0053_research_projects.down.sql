-- Rollback of 0053_research_projects.sql.
--
-- Destructive: every research project goes, with its items, findings, citations and validations. The
-- evidence sources they cite are untouched. It refuses while a project exists, so a rollback of the
-- schema cannot quietly delete the work.
do $$
begin
  if exists (select 1 from crm.research_projects) then
    raise exception 'crm.research_projects has rows; export or delete them before rolling 0053 back';
  end if;
end $$;

drop table if exists crm.research_validations;
drop table if exists crm.research_finding_sources;
drop table if exists crm.research_findings;
drop table if exists crm.research_items;
drop table if exists crm.research_projects;
