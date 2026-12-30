-- Disposable databases only. Removing this column loses recorded cost classifications.
do $$ begin
  if exists (select 1 from crm.delivery_project_costs where category <> 'uncategorized') then
    raise exception 'Classified cost history must be retained';
  end if;
end $$;
alter table crm.delivery_project_costs drop column if exists category;
