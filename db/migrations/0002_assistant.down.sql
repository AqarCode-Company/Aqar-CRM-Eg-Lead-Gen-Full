-- 0002_assistant.down.sql
--
-- Rollback for 0002_assistant.sql. NOT run automatically by scripts/apply-migrations.mjs.
--
-- Dropping these tables loses the assistant's conversation log, its proposals, its skills and their
-- evaluation history, and the settings row holding the encrypted provider key. Nothing in the CRM
-- business tables (companies, contacts, opportunities, activities) is touched: the assistant never
-- wrote to them, so a rollback leaves the CRM data exactly as it was.
--
-- The API token columns live in crm.api_tokens (0001-era schema), not here, so a rollback does not
-- revoke a token the owner minted; revoke it from the token screen or set revoked_at.

drop table if exists crm.assistant_skill_runs;
drop table if exists crm.assistant_skills;
drop table if exists crm.assistant_proposals;
drop table if exists crm.assistant_messages;
drop table if exists crm.assistant_settings;
