-- Rollback for 0028_workspace_qualified_channel_conversations.sql.
alter table crm.channel_conversations
  drop constraint if exists channel_conversations_workspace_account_fk;

drop index if exists crm.channel_accounts_workspace_id_uidx;
