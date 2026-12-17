-- 0005_provider_last_test.sql
-- The outcome of the last connection test, kept on the provider so the card can show whether it
-- still works without testing again. Rollback: 0005_provider_last_test.down.sql.
alter table crm.assistant_providers
  add column if not exists last_test_at         timestamptz,
  add column if not exists last_test_ok         boolean,
  add column if not exists last_test_error      text,
  add column if not exists last_test_model      text,
  add column if not exists last_test_latency_ms integer;
