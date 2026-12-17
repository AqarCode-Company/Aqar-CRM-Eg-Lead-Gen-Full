-- 0014_template_screen.sql
-- Two reads the screens need, both over what 0013 already created: the WhatsApp templates Meta has to
-- approve, and, per inbox row, whether the 24-hour service window is still open.
-- Additive only. No table changes meaning, no row moves.
-- Rollback: 0014_template_screen.down.sql.

-- Meta's own id for a template, the reason it was refused, and when we last read the list. The
-- screen can then say why a template is unusable instead of only that it is.
alter table crm.whatsapp_templates add column if not exists meta_id text;
alter table crm.whatsapp_templates add column if not exists rejected_reason text;
alter table crm.whatsapp_templates add column if not exists synced_at timestamptz;

create index if not exists whatsapp_templates_status_idx
  on crm.whatsapp_templates (workspace_id, status, updated_at desc);

-- The same union as 0013, one column wider. window_expires_at is null for the page comments and
-- Instagram DMs, which carry no such window, so a caller can tell "no window" from "window closed".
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
