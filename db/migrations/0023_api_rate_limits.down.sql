-- Optional destructive rollback. Nothing else references this table, and it holds only counters.
drop table if exists crm.api_rate_limits;
