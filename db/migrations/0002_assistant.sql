-- 0002_assistant.sql
--
-- The in-app AI assistant: provider settings, the conversation log, proposals the assistant makes,
-- the skill files it can load, the evaluation runs that measure a skill, and the API tokens the
-- Instinct integration uses.
--
-- Two rules this schema is built around:
--
--   1. The provider key never leaves the server. It is stored encrypted (AES-256-GCM) in
--      assistant_settings.key_ciphertext and only a masked hint is ever read back, so no endpoint,
--      bundle or log line can carry the key itself.
--   2. The assistant proposes, the owner approves. A proposal is a row here; nothing in this schema
--      lets the assistant write to crm.companies, crm.opportunities or any other business table.
--      Applying an approved proposal is the owner's action through the app's own service layer.
--
-- Every table is scoped to a workspace (the Firebase Auth uid of its owner), like the rest of the
-- schema. Forward-only; the down file documents the rollback and is not run automatically.

create schema if not exists crm;

-- One row per workspace. The key columns stay null until the owner saves a key.
create table if not exists crm.assistant_settings (
  workspace_id    text primary key references crm.workspaces(id) on delete cascade,
  provider        text not null default 'openrouter',
  key_ciphertext  text,
  key_hint        text,
  key_saved_at    timestamptz,
  model_id        text,
  enabled         boolean not null default true,
  daily_request_cap integer,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- The conversation, one row per message. Kept so the widget can reopen a thread and so a
-- proposal can point at the message that produced it.
create table if not exists crm.assistant_messages (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  conversation_id   text not null,
  role              text not null check (role in ('user', 'assistant', 'system')),
  content           text not null default '',
  model_id          text,
  prompt_tokens     integer,
  completion_tokens integer,
  error             text,
  created_at        timestamptz not null default now()
);
create index if not exists assistant_messages_thread_idx
  on crm.assistant_messages (workspace_id, conversation_id, created_at);

-- A change the assistant wants to make. The assistant may only create these; it may not move one
-- past 'proposed'. The owner decides, and applying happens in the app's own code.
create table if not exists crm.assistant_proposals (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  conversation_id text,
  message_id      text,
  tool            text not null,
  summary         text not null default '',
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'proposed'
                  check (status in ('proposed', 'approved', 'rejected', 'applied', 'failed')),
  decided_at      timestamptz,
  applied_at      timestamptz,
  result          jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists assistant_proposals_ws_idx
  on crm.assistant_proposals (workspace_id, created_at desc);

-- A skill is an instruction file the assistant can load. `source_url` records where it came from,
-- `body` is the adapted text actually used, and the counters come from evaluation runs, not from
-- the model's own opinion of itself.
create table if not exists crm.assistant_skills (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  slug          text not null,
  title         text not null,
  body          text not null default '',
  source_url    text,
  enabled       boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, slug)
);

-- One row per evaluation of a skill: the case, what the skill produced, whether it passed, and the
-- failure reason when it did not. This is what lets a skill be compared against another instead of
-- accumulating untested.
create table if not exists crm.assistant_skill_runs (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  skill_id      text not null references crm.assistant_skills(id) on delete cascade,
  case_label    text not null,
  passed        boolean not null default false,
  notes         text,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);
create index if not exists assistant_skill_runs_skill_idx
  on crm.assistant_skill_runs (workspace_id, skill_id, created_at desc);
