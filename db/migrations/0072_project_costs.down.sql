-- Disposable databases only. This removes the project cost ledger.
do $$ begin
  if exists (select 1 from crm.delivery_project_costs) then
    raise exception 'Project cost ledger is not empty; retain financial history';
  end if;
end $$;
drop table if exists crm.delivery_project_costs;
