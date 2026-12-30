-- Disposable databases only. Preserve recorded settlement history.
do $$ begin
  if exists (select 1 from crm.partner_settlements) then raise exception 'Partner settlements are not empty'; end if;
end $$;
drop table if exists crm.partner_settlements;
