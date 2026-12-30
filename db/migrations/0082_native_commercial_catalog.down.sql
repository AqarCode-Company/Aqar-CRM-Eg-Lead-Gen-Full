-- Disposable databases only. Native offerings and proposal links must be explicitly cleared first.
do $$ begin
  if exists (select 1 from crm.commercial_catalog_entries where source_id is null)
     or exists (select 1 from crm.commercial_proposal_catalog_lines) then
    raise exception 'Refusing rollback while native commercial catalog data exists';
  end if;
end $$;
drop table crm.commercial_proposal_catalog_lines;
alter table crm.commercial_catalog_entries
  drop constraint commercial_catalog_workspace_id_uq,
  drop constraint commercial_catalog_native_ck,
  drop column billing_unit, drop column price_egp, drop column name_en, drop column name_ar,
  alter column source_id set not null;
