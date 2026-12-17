-- 0015_demo_flag.sql
-- A demo project is not a prospect.
--
-- The CRM holds his real base and also the demo work: the sites built to show what the service looks
-- like. Those must never be counted, filtered or followed up as real prospects, so they carry a flag
-- and the prospect view leaves them out. A demo is marked, never inferred from a name or a source.
-- Rollback: 0015_demo_flag.down.sql.

alter table crm.companies add column if not exists is_demo boolean not null default false;

-- The prospect list reads this on every page; the index keeps the exclusion cheap.
create index if not exists companies_not_demo_idx
  on crm.companies (workspace_id, current_stage_code)
  where is_demo = false;
