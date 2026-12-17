-- 0007_campaigns.sql
-- The outreach data model: a campaign, its steps, who it targets, every send, and the two records
-- the sending policy reads (suppressed addresses and per-domain state).
-- The app never sends: an email agent pulls the queue and pushes results back, so a send row is
-- the record of what went out, with the recipient's local time, the zone it was read in and the
-- rule that allowed it. Rollback: 0007_campaigns.down.sql.

create table if not exists crm.campaigns (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  name          text not null,
  status        text not null default 'draft'
                check (status in ('draft', 'approved', 'running', 'paused', 'done')),
  goal          text,
  icp           jsonb not null default '{}'::jsonb,
  settings      jsonb not null default '{}'::jsonb,
  country_code  text,
  timezone      text not null default 'Africa/Cairo',
  started_at    timestamptz,
  paused_at     timestamptz,
  pause_reason  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists campaigns_ws_idx on crm.campaigns (workspace_id, created_at desc);

create table if not exists crm.campaign_steps (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  campaign_id   text not null references crm.campaigns(id) on delete cascade,
  position      integer not null,
  channel       text not null check (channel in ('email', 'whatsapp', 'call')),
  register      text not null default 'casual' check (register in ('casual', 'formal')),
  subject       text,
  body          text not null default '',
  wait_days     integer not null default 3,
  created_at    timestamptz not null default now(),
  unique (campaign_id, position)
);

create table if not exists crm.campaign_targets (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  campaign_id   text not null references crm.campaigns(id) on delete cascade,
  company_id    text not null references crm.companies(id) on delete cascade,
  contact_id    text references crm.contacts(id) on delete set null,
  channel       text not null check (channel in ('email', 'whatsapp', 'call')),
  address       text,
  domain        text,
  tier          text not null check (tier in ('A', 'B', 'C')),
  score         integer not null default 0,
  reasons       jsonb not null default '[]'::jsonb,
  status        text not null default 'queued'
                check (status in ('queued', 'sent', 'replied', 'bounced', 'suppressed', 'done', 'skipped')),
  created_at    timestamptz not null default now(),
  unique (campaign_id, company_id, channel)
);
create index if not exists campaign_targets_queue_idx
  on crm.campaign_targets (campaign_id, status, tier);

create table if not exists crm.campaign_sends (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  campaign_id   text not null references crm.campaigns(id) on delete cascade,
  target_id     text not null references crm.campaign_targets(id) on delete cascade,
  step_id       text references crm.campaign_steps(id) on delete set null,
  channel       text not null check (channel in ('email', 'whatsapp', 'call')),
  address       text not null,
  status        text not null default 'queued'
                check (status in ('queued', 'sent', 'delivered', 'bounced', 'complained', 'replied')),
  bounce_kind   text check (bounce_kind in ('hard', 'soft')),
  local_clock   text,
  timezone      text,
  allowed_by    text,
  external_id   text,
  sent_at       timestamptz,
  created_at    timestamptz not null default now(),
  -- One address never gets the same step twice.
  unique (campaign_id, target_id, step_id)
);
create index if not exists campaign_sends_external_idx
  on crm.campaign_sends (workspace_id, external_id);

create table if not exists crm.email_suppressions (
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  address       text not null,
  reason        text not null check (reason in ('complaint', 'unsubscribe', 'hard_bounce', 'manual')),
  note          text,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, address)
);

create table if not exists crm.email_domain_state (
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  domain        text not null,
  soft_bounces  integer not null default 0,
  paused_at     timestamptz,
  pause_reason  text,
  last_sent_on  date,
  primary key (workspace_id, domain)
);
