-- Rollback of 0057_api_token_expiry.sql.
-- This deliberately restores indefinite token validity; only use for a coordinated rollback.

drop index if exists crm.api_tokens_active_expiry_idx;
alter table crm.api_tokens drop column if exists expires_at;
