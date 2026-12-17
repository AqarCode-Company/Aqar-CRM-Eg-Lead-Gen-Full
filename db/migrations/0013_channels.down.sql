-- Rollback for 0013_channels.sql.
drop view if exists crm.inbox_items;
drop table if exists crm.whatsapp_templates;
drop table if exists crm.channel_handoffs;
drop table if exists crm.channel_messages;
drop table if exists crm.channel_conversations;
drop table if exists crm.channel_accounts;
