-- 0013_channels.sql
-- The channel layer the chatbot needs: one row per connected client channel, one conversation per
-- contact, one unified message table for every channel that is not Facebook or Instagram, the
-- handoffs the bot raises, and the WhatsApp template records Meta requires outside the 24h window.
-- Rollback: 0013_channels.down.sql.
--
-- Additive only. crm.social_replies keeps its shape and its rows: the two channels it already holds
-- (page comments, Instagram DMs) stay exactly where they are, and crm.inbox_items is the single read
-- surface that unions them with the new table.

-- One client channel: a WhatsApp number, a Telegram bot, later a page or an Instagram account. The
-- external key is what Meta or Telegram routes by (phone_number_id, bot id), so several clients can
-- share this app and never see each other's traffic.
create table if not exists crm.channel_accounts (
  id                    text primary key,
  workspace_id          text not null references crm.workspaces(id) on delete cascade,
  company_id            text references crm.companies(id) on delete set null,
  channel               text not null check (channel in ('whatsapp', 'telegram', 'messenger', 'instagram')),
  external_key          text not null,
  display_name          text,
  status                text not null default 'pending'
                        check (status in ('pending', 'connected', 'restricted', 'disabled')),
  -- Channel-specific fields: waba_id and display_number for WhatsApp, bot username for Telegram.
  settings              jsonb not null default '{}'::jsonb,
  -- One client's token, sealed the same way the social page tokens are. Never returned to a browser.
  credentials_ciphertext text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (channel, external_key)
);

-- One conversation per contact per channel. last_inbound_at and window_expires_at are what decide
-- whether a free-form reply is legal; they belong to the conversation, not to a message.
create table if not exists crm.channel_conversations (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  channel_account_id text not null references crm.channel_accounts(id) on delete cascade,
  external_contact  text not null,
  display_name      text,
  last_inbound_at   timestamptz,
  last_outbound_at  timestamptz,
  window_expires_at timestamptz,
  needs_human       boolean not null default false,
  bot_paused        boolean not null default false,
  -- Consecutive answers the bot could not give with confidence; rule 4 fires at two.
  low_confidence_streak int not null default 0,
  tags              text[] not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (channel_account_id, external_contact)
);

create index if not exists channel_conversations_window_idx
  on crm.channel_conversations (workspace_id, window_expires_at desc);

-- The unified message table for the channels this layer owns. Same shape the inbox already renders:
-- external id, author, body, media, received time, delivery status, and the raw payload for audit.
create table if not exists crm.channel_messages (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  channel_account_id text not null references crm.channel_accounts(id) on delete cascade,
  conversation_id   text references crm.channel_conversations(id) on delete cascade,
  direction         text not null default 'in' check (direction in ('in', 'out')),
  external_id       text not null,
  external_contact  text,
  author_name       text,
  kind              text not null default 'text',
  body              text,
  media_id          text,
  media_mime        text,
  media_path        text,
  delivery_status   text,
  draft             text,
  status            text not null default 'new'
                    check (status in ('new', 'drafted', 'approved', 'sent', 'ignored', 'failed')),
  sent_at           timestamptz,
  received_at       timestamptz not null default now(),
  raw               jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Meta and Telegram retry: the same message may arrive three times.
  unique (channel_account_id, external_id)
);

create index if not exists channel_messages_inbox_idx
  on crm.channel_messages (workspace_id, status, received_at desc);

-- Every handoff the bot raises, with the rule that fired, so the report can say why.
create table if not exists crm.channel_handoffs (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  conversation_id text not null references crm.channel_conversations(id) on delete cascade,
  reason          text not null,
  detail          text,
  created_at      timestamptz not null default now(),
  -- In-app is the notification: the row is visible to whoever is signed in. Email is the escalation
  -- when nobody claims it within ten minutes, and both times are recorded so a miss is visible.
  notified_at     timestamptz,
  escalated_at    timestamptz,
  resolved_at     timestamptz
);

create index if not exists channel_handoffs_open_idx
  on crm.channel_handoffs (workspace_id, created_at desc) where resolved_at is null;

-- A template must be approved by Meta before it may be sent outside the window.
create table if not exists crm.whatsapp_templates (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  channel_account_id text not null references crm.channel_accounts(id) on delete cascade,
  name               text not null,
  language           text not null default 'ar',
  category           text not null default 'utility' check (category in ('utility', 'marketing', 'authentication')),
  status             text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paused')),
  body               text,
  variables          jsonb not null default '[]'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (channel_account_id, name, language)
);

-- One read surface for the inbox: the page comments and Instagram DMs that already exist, unioned
-- with the channels this layer owns. The screen can move to this view without losing a row.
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
         a.platform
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
         acc.channel as platform
    from crm.channel_messages m
    join crm.channel_accounts acc on acc.id = m.channel_account_id;
