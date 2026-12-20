-- 0031_api_token_and_rate_limit_integrity.sql
-- Two operational integrity gaps found by the Phase 0 audit:
--   * api_tokens.token_hash had no unique constraint while token resolution takes the first row;
--   * api_rate_limits.workspace_id had no foreign key to the tenant root.
--
-- The unique index refuses to build if historical duplicates exist: two rows with one hash must be
-- resolved deliberately, never by letting one of them silently win.

do $$
begin
  if exists (
    select 1 from crm.api_tokens group by token_hash having count(*) > 1
  ) then
    raise exception 'Duplicate crm.api_tokens.token_hash rows exist; resolve them before applying 0030';
  end if;
end $$;

create unique index if not exists api_tokens_token_hash_uidx on crm.api_tokens (token_hash);

-- NOT VALID preserves any historical orphan rows for audit while enforcing every new write.
alter table crm.api_rate_limits
  add constraint api_rate_limits_workspace_fk
  foreign key (workspace_id) references crm.workspaces (id) on delete cascade not valid;
