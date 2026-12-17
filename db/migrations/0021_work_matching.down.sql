drop table if exists crm.work_posts;
drop table if exists crm.skill_profiles;
delete from crm.schema_migrations where version = '0021_work_matching';
