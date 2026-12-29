-- Disposable databases only. Explicitly clear the links before rollback.
do $$ begin
  if exists (select 1 from crm.research_brief_links) then
    raise exception 'Refusing rollback: research brief links still exist';
  end if;
end $$;
drop table if exists crm.research_brief_links;
