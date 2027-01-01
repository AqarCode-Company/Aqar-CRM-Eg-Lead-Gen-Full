-- API tokens must have a bounded lifetime.
--
-- New tokens expire 90 days after minting. Existing tokens receive a one-time
-- 90-day grace period from this migration so rollout does not unexpectedly
-- invalidate integrations on deployment day.
--
-- Rollback removes the expiry column and restores the previous indefinite-token
-- behavior. Do not roll back this migration as a routine deployment operation.

alter table crm.api_tokens
  add column if not exists expires_at timestamptz;

update crm.api_tokens
   set expires_at = now() + interval '90 days'
 where expires_at is null;

alter table crm.api_tokens
  alter column expires_at set default (now() + interval '90 days'),
  alter column expires_at set not null;

create index if not exists api_tokens_active_expiry_idx
  on crm.api_tokens (expires_at)
  where revoked_at is null;
