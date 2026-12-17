drop view crm.inbox_items;
create view crm.inbox_items as
  select r.id,
         r.workspace_id,
         case when r.kind = 'comment' then 'facebook' else 'instagram' end as channel,
         r.account_id as channel_account_id,
         null::text as conversation_id,
         r.kind,
         r.external_id,
         r.parent_external_id,
         r.author_name,
         r.author_external_id,
         r.body,
         r.permalink,
         r.received_at,
         r.draft,
         r.draft_source,
         r.status,
         r.sent_at,
         r.external_reply_id,
         r.error,
         null::text as delivery_status,
         a.display_name,
         a.platform,
         null::timestamptz as window_expires_at
    from crm.social_replies r
    join crm.social_accounts a on a.id = r.account_id
  union all
  select m.id,
         m.workspace_id,
         acc.channel,
         m.channel_account_id,
         m.conversation_id,
         m.kind,
         m.external_id,
         null::text as parent_external_id,
         m.author_name,
         m.external_contact as author_external_id,
         m.body,
         null::text as permalink,
         m.received_at,
         m.draft,
         null::text as draft_source,
         m.status,
         m.sent_at,
         null::text as external_reply_id,
         null::text as error,
         m.delivery_status,
         acc.display_name,
         acc.channel as platform,
         cv.window_expires_at
    from crm.channel_messages m
    join crm.channel_accounts acc on acc.id = m.channel_account_id
    left join crm.channel_conversations cv on cv.id = m.conversation_id;

update crm.chatbots set enabled = false where channel in ('messenger', 'instagram', 'telegram');
alter table crm.chatbots drop constraint chatbots_enabled_account;
alter table crm.chatbots add constraint chatbots_check check (not enabled or (channel_account_id is not null and channel = 'whatsapp'));
drop index crm.channel_accounts_social_account_idx;
alter table crm.channel_accounts drop column social_account_id;
alter table crm.social_accounts drop constraint social_accounts_chatbot_workspace_key;
