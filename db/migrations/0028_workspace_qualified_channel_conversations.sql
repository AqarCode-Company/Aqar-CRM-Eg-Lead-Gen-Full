-- 0028_workspace_qualified_channel_conversations.sql
-- A conversation belongs to the same workspace as its channel account.
-- NOT VALID preserves legacy rows for audit/remediation while enforcing all new writes.

create unique index if not exists channel_accounts_workspace_id_uidx
  on crm.channel_accounts (workspace_id, id);

alter table crm.channel_conversations
  add constraint channel_conversations_workspace_account_fk
  foreign key (workspace_id, channel_account_id)
  references crm.channel_accounts (workspace_id, id)
  on delete cascade
  not valid;
