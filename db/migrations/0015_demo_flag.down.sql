-- Rollback for 0015_demo_flag.sql.
drop index if exists crm.companies_not_demo_idx;
alter table crm.companies drop column if exists is_demo;
