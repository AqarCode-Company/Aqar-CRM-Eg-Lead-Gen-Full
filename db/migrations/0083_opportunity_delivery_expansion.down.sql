-- Disposable databases only. Clear expansion links explicitly before removing their history.
do $$ begin
  if exists (select 1 from crm.opportunities where source_delivery_project_id is not null) then
    raise exception 'Refusing rollback while delivery expansion links exist';
  end if;
end $$;
drop index if exists crm.opportunities_expansion_project_idx;
alter table crm.opportunities
  drop constraint opportunities_expansion_project_fk,
  drop constraint opportunities_expansion_company_ck,
  drop column source_delivery_project_id;
alter table crm.delivery_projects drop constraint delivery_projects_workspace_company_id_uq;
