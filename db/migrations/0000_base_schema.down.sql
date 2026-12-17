-- Rollback for 0000_base_schema.sql.
-- This drops the whole crm schema and every row in it. It is the correct inverse of a base schema
-- migration and the wrong thing to run on a database that matters, so it says so before it does it.
do $$
begin
  if exists (select 1 from crm.companies limit 1) then
    raise exception 'refusing to drop crm: it still holds rows. Empty it deliberately first.';
  end if;
end
$$;
drop schema if exists crm cascade;
