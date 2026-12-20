-- Reverses only the objects 0031 added; it never drops data.
alter table crm.api_rate_limits
  drop constraint if exists api_rate_limits_workspace_fk;

drop index if exists crm.api_tokens_token_hash_uidx;
