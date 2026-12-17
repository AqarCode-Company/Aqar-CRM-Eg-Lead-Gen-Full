-- Rollback for 0007. Loses every campaign, its targets and the send history.
drop table if exists crm.email_domain_state;
drop table if exists crm.email_suppressions;
drop table if exists crm.campaign_sends;
drop table if exists crm.campaign_targets;
drop table if exists crm.campaign_steps;
drop table if exists crm.campaigns;
