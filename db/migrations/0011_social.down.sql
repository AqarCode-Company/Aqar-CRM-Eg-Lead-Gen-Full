-- Rollback for 0011_social.sql. The reads and the replies go first, then the posts, then the
-- calendars, then the accounts they all hang off.
drop table if exists crm.social_ad_reads;
drop table if exists crm.social_metrics;
drop table if exists crm.social_replies;
drop table if exists crm.social_posts;
drop table if exists crm.social_calendars;
drop table if exists crm.social_accounts;
