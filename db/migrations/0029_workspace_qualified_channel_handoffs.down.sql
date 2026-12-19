-- Rollback for 0029_workspace_qualified_channel_handoffs.sql.
alter table crm.channel_handoffs
  drop constraint if exists channel_handoffs_workspace_conversation_fk;
