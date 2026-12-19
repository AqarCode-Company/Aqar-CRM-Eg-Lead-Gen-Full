-- 0029_workspace_qualified_channel_handoffs.sql
-- A handoff must refer to a conversation owned by the same workspace.
-- NOT VALID keeps historical rows available for audit/remediation while enforcing new writes.

alter table crm.channel_handoffs
  add constraint channel_handoffs_workspace_conversation_fk
  foreign key (workspace_id, conversation_id)
  references crm.channel_conversations (workspace_id, id)
  on delete cascade
  not valid;
