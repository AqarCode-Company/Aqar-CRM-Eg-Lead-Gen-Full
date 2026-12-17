-- Reuse channel_conversations, channel_messages and channel_handoffs so the bot and staff
-- see the same inbox. All new relationships carry the workspace and, where relevant, account.
alter table crm.channel_accounts add constraint channel_accounts_chatbot_workspace_key unique (workspace_id, channel, id);
alter table crm.channel_messages add constraint channel_messages_chatbot_account_key unique (workspace_id, channel_account_id, id);

create table crm.chatbots (
  id text primary key,
  workspace_id text not null,
  channel text not null check (channel in ('whatsapp', 'telegram', 'messenger', 'instagram')),
  channel_account_id text unique,
  name text not null check (char_length(trim(name)) between 1 and 80),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, channel_account_id, id),
  check (not enabled or (channel_account_id is not null and channel = 'whatsapp')),
  foreign key (workspace_id, channel, channel_account_id) references crm.channel_accounts (workspace_id, channel, id) on delete cascade
);

create unique index chatbot_one_channel_draft on crm.chatbots (workspace_id, channel) where channel_account_id is null;

create table crm.chatbot_answers (
  id text primary key,
  workspace_id text not null,
  bot_id text not null,
  question text not null check (char_length(trim(question)) between 1 and 200),
  question_key text not null check (question_key <> ''),
  answer text not null check (char_length(trim(answer)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (bot_id, question_key),
  foreign key (workspace_id, bot_id) references crm.chatbots (workspace_id, id) on delete cascade
);

-- One bot decision per inbound id. The log holds the actual text the bot chose at the time,
-- not the current FAQ, so edits do not rewrite history. Never retry an uncertain send blindly.
create table crm.chatbot_decisions (
  inbound_message_id text primary key,
  workspace_id text not null,
  channel_account_id text not null,
  bot_id text not null,
  decision text not null check (decision in ('answer', 'clarify', 'handoff', 'hold')),
  reason text,
  reply text,
  delivery text not null default 'none' check (delivery in ('none', 'pending', 'sent', 'failed', 'uncertain')),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, channel_account_id, bot_id) references crm.chatbots (workspace_id, channel_account_id, id) on delete cascade,
  foreign key (workspace_id, channel_account_id, inbound_message_id) references crm.channel_messages (workspace_id, channel_account_id, id) on delete cascade
);
create index chatbot_decisions_bot_idx on crm.chatbot_decisions (workspace_id, bot_id, created_at desc);
create index chatbot_messages_conversation_idx on crm.channel_messages (workspace_id, conversation_id, received_at desc);

alter table crm.channel_conversations add column last_human_reply_at timestamptz;

alter table crm.channel_conversations add constraint channel_conversations_chatbot_workspace_key unique (workspace_id, id);
create table crm.chatbot_staff_sends (
  workspace_id text not null,
  conversation_id text not null,
  request_id uuid not null,
  outcome text not null default 'uncertain' check (outcome in ('sent', 'failed', 'uncertain')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, request_id),
  foreign key (workspace_id, conversation_id) references crm.channel_conversations (workspace_id, id) on delete cascade
);
