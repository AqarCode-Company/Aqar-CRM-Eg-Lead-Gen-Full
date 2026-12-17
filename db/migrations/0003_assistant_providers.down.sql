-- 0003_assistant_providers.down.sql
--
-- Rollback for 0003_assistant_providers.sql. NOT run automatically.
--
-- What this cannot restore: the provider keys. The forward migration moved each key from
-- crm.assistant_settings into crm.assistant_providers and dropped the old columns. Rolling back
-- therefore loses every stored provider key: the owner has to enter them again after re-applying
-- 0002. Nothing else is lost: conversations, proposals, skills and their runs stay untouched.
--
-- Note the order: the columns come back before the table goes, so a re-apply of 0002 does not have
-- to guess.

alter table crm.assistant_messages
  drop column if exists estimated_cost_usd,
  drop column if exists provider_label,
  drop column if exists provider_id;

alter table crm.assistant_settings
  add column if not exists key_ciphertext text,
  add column if not exists key_hint text,
  add column if not exists key_saved_at timestamptz;

alter table crm.assistant_settings drop column if exists provider_id;

drop table if exists crm.assistant_providers;
