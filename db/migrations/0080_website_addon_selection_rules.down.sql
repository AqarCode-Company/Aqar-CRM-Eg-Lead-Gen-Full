-- Disposable databases only. Dropping this table deletes configured selection rules.
do $$ begin
  if exists (select 1 from crm.website_addon_selection_rules) then
    raise exception 'Selection rules must be explicitly cleared before rollback';
  end if;
end $$;
drop table if exists crm.website_addon_selection_rules;
