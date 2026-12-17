-- Rollback for 0005. Loses only the stored last-test outcome.
alter table crm.assistant_providers
  drop column if exists last_test_latency_ms, drop column if exists last_test_model,
  drop column if exists last_test_error, drop column if exists last_test_ok,
  drop column if exists last_test_at;
