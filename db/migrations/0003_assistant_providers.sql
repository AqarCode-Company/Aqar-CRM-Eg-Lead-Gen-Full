-- 0003_assistant_providers.sql
--
-- More than one model provider, without one integration per vendor.
--
-- Two adapter kinds cover the field: `openrouter`, whose catalogue carries per-model pricing and is
-- what lets the picker group free and paid, and `openai_compatible`, which covers every provider
-- that speaks the OpenAI chat-completions shape (Gemini, Groq, Zhipu, SiliconFlow, Mistral,
-- Cerebras...). Those become rows in this table, not code.
--
-- Keys move here from crm.assistant_settings: one sealed key per provider per workspace. The old
-- key columns are dropped, so a key cannot exist in two places with two different lifetimes.
--
-- Forward-only. The down file documents the rollback and says what cannot be restored.

create schema if not exists crm;

create table if not exists crm.assistant_providers (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  kind              text not null default 'openai_compatible'
                    check (kind in ('openrouter', 'openai_compatible')),
  label             text not null,
  base_url          text,
  key_ciphertext    text,
  key_hint          text,
  key_saved_at      timestamptz,
  models            jsonb not null default '[]'::jsonb,
  models_fetched_at timestamptz,
  allow_fallback    boolean not null default false,
  enabled           boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, label)
);
create index if not exists assistant_providers_ws_idx
  on crm.assistant_providers (workspace_id, created_at);

-- Move an existing OpenRouter key into a provider row, so nobody has to re-enter it.
insert into crm.assistant_providers
  (id, workspace_id, kind, label, base_url, key_ciphertext, key_hint, key_saved_at)
select
  'prov-' || replace(gen_random_uuid()::text, '-', ''),
  workspace_id,
  'openrouter',
  'OpenRouter',
  'https://openrouter.ai/api/v1',
  key_ciphertext,
  key_hint,
  key_saved_at
from crm.assistant_settings
where key_ciphertext is not null
on conflict (workspace_id, label) do nothing;

alter table crm.assistant_settings
  add column if not exists provider_id text references crm.assistant_providers(id) on delete set null;

update crm.assistant_settings s
   set provider_id = p.id
  from crm.assistant_providers p
 where p.workspace_id = s.workspace_id
   and p.kind = 'openrouter'
   and s.provider_id is null;

-- The key now lives on the provider row only.
alter table crm.assistant_settings drop column if exists key_ciphertext;
alter table crm.assistant_settings drop column if exists key_hint;
alter table crm.assistant_settings drop column if exists key_saved_at;

-- Which provider answered, and what the call cost, per message. Prices differ by orders of magnitude
-- between providers, so cost is recorded per provider and per model rather than assumed.
alter table crm.assistant_messages
  add column if not exists provider_id text,
  add column if not exists provider_label text,
  add column if not exists estimated_cost_usd numeric(12, 6);
