-- Link to the original FB/IG social account instead of copying the sealed credential.
alter table crm.social_accounts add constraint social_accounts_chatbot_workspace_key unique (workspace_id, id);
alter table crm.channel_accounts add column social_account_id text;
alter table crm.channel_accounts add constraint channel_accounts_social_workspace_fk
  foreign key (workspace_id, social_account_id) references crm.social_accounts (workspace_id, id);
create unique index channel_accounts_social_account_idx on crm.channel_accounts (social_account_id) where social_account_id is not null;
alter table crm.chatbots drop constraint chatbots_check;
alter table crm.chatbots add constraint chatbots_enabled_account check (not enabled or channel_account_id is not null);

-- A Meta DM may already be in the historical inbox or arrive there from a periodic provider sync.
-- Prefer the channel message with its bot thread, but only if the same account and provider ID
-- prove the records are identical. A blank ID or local placeholder is never evidence of a match.
create or replace view crm.inbox_items as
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
         null::timestamptz as window_expires_at,
         (nullif(btrim(r.external_id), '') is null or r.external_id like 'unverified:%') as provider_identity_missing
    from crm.social_replies r
    join crm.social_accounts a on (a.workspace_id, a.id) = (r.workspace_id, r.account_id)
   where r.kind <> 'dm' or nullif(btrim(r.external_id), '') is null or r.external_id like 'unverified:%'
      or not exists (
        select 1 from crm.channel_accounts ca join crm.channel_messages m
          on (m.workspace_id, m.channel_account_id) = (ca.workspace_id, ca.id)
         where ca.workspace_id = r.workspace_id and ca.social_account_id = r.account_id
           and ca.channel in ('instagram','messenger') and m.direction = 'in'
           and m.external_id = r.external_id
      )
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
         cv.window_expires_at,
         (nullif(btrim(m.external_id), '') is null or m.external_id like 'unverified:%') as provider_identity_missing
    from crm.channel_messages m
    join crm.channel_accounts acc on (acc.workspace_id, acc.id) = (m.workspace_id, m.channel_account_id)
    left join crm.channel_conversations cv on (cv.workspace_id, cv.channel_account_id, cv.id) = (m.workspace_id, m.channel_account_id, m.conversation_id);
