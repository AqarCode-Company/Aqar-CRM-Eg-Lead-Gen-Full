drop table crm.chatbot_staff_sends;
alter table crm.channel_conversations drop constraint channel_conversations_chatbot_workspace_key;
alter table crm.channel_conversations drop column last_human_reply_at;
drop index crm.chatbot_messages_conversation_idx;
drop table crm.chatbot_decisions;
drop table crm.chatbot_answers;
drop table crm.chatbots;
alter table crm.channel_messages drop constraint channel_messages_chatbot_account_key;
alter table crm.channel_accounts drop constraint channel_accounts_chatbot_workspace_key;
