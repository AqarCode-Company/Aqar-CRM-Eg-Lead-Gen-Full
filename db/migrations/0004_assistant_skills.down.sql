-- 0004_assistant_skills.down.sql
--
-- Rollback for 0004_assistant_skills.sql. NOT run automatically.
-- Loses: every skill version after the current text, and every evaluation run and its results.
-- Keeps: the skills themselves (title and body as of their current version).

drop index if exists crm.assistant_skill_runs_case_arm_idx;
delete from crm.assistant_skill_runs where run_id is not null;
alter table crm.assistant_skill_runs
  drop column if exists cost_usd, drop column if exists error, drop column if exists output,
  drop column if exists checks, drop column if exists score, drop column if exists skill_version,
  drop column if exists arm, drop column if exists case_id, drop column if exists run_id;
drop table if exists crm.assistant_eval_runs;
drop table if exists crm.assistant_skill_versions;
alter table crm.assistant_skills
  drop column if exists source_hash, drop column if exists source_fetched_at,
  drop column if exists origin, drop column if exists current_version,
  drop column if exists triggers, drop column if exists job;
