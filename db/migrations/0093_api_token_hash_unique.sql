-- A bearer token hash must identify exactly one API token record.
do $$
begin
  if exists (
    select token_hash
      from crm.api_tokens
     where token_hash is not null
     group by token_hash
    having count(*) > 1
  ) then
    raise exception 'Duplicate API token hashes exist; reconcile them before applying migration 0093.';
  end if;
end $$;

create unique index if not exists api_tokens_token_hash_uidx
  on crm.api_tokens (token_hash)
  where token_hash is not null;
