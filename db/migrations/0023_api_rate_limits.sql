-- Shared, atomic API rate-limit counters across Express and serverless instances.
-- One bounded row per workspace/action; counters reset when the fixed window expires.
create table if not exists crm.api_rate_limits (
  workspace_id      text not null,
  action            text not null check (action in ('email-send', 'sheets-fetch')),
  window_started_at timestamptz not null,
  request_count     integer not null check (request_count >= 0),
  updated_at        timestamptz not null default now(),
  primary key (workspace_id, action)
);
