-- Rollback of 0063_competitor_markets_and_brief_systems.sql.
--
-- Destructive: competitors forget which markets they work in, and briefs forget the system they
-- build. The competitors and the briefs themselves stay.
-- Run it with `psql -1 -v ON_ERROR_STOP=1`: the file opens no transaction.

drop index if exists crm.solution_briefs_ws_system_idx;
alter table crm.solution_briefs drop constraint if exists solution_briefs_workspace_system_fk;
alter table crm.solution_briefs drop column if exists system_id;

drop table if exists crm.competitor_markets;
