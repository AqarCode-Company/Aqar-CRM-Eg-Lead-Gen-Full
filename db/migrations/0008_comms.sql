-- 0008_comms.sql
-- The communication layer: what the customer said and what we sent, and the queue his own email
-- agent pulls from.
--
-- The app never sends mail. A message the app wants delivered is a row in comms_outbox; his email
-- agent claims it, sends it, and pushes the outcome back. Ingested text is data: it is stored,
-- shown on the timeline and never executed, and nothing in this path calls a model.
-- Rollback: 0008_comms.down.sql.

create table if not exists crm.comms_events (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  -- The other system's id for this message. Unique per workspace, which is what makes ingestion
  -- idempotent: the same message delivered twice is stored once.
  external_id   text,
  channel       text not null check (channel in ('email', 'whatsapp', 'call', 'sms', 'note')),
  direction     text not null check (direction in ('in', 'out')),
  kind          text not null default 'message' check (kind in ('message', 'summary', 'note')),
  occurred_at   timestamptz not null,
  company_id    text references crm.companies(id) on delete set null,
  contact_id    text references crm.contacts(id) on delete set null,
  address       text,
  subject       text,
  body          text not null default '',
  source        text not null default 'email_agent'
                check (source in ('email_agent', 'manual', 'call', 'campaign', 'import')),
  campaign_id   text references crm.campaigns(id) on delete set null,
  created_at    timestamptz not null default now()
);
create unique index if not exists comms_events_external_idx
  on crm.comms_events (workspace_id, external_id);
create index if not exists comms_events_company_idx
  on crm.comms_events (workspace_id, company_id, occurred_at desc);
create index if not exists comms_events_contact_idx
  on crm.comms_events (workspace_id, contact_id, occurred_at desc);

create table if not exists crm.comms_outbox (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  campaign_id   text references crm.campaigns(id) on delete set null,
  target_id     text references crm.campaign_targets(id) on delete set null,
  step_id       text references crm.campaign_steps(id) on delete set null,
  channel       text not null check (channel in ('email', 'whatsapp', 'call')),
  address       text not null,
  subject       text,
  body          text not null default '',
  status        text not null default 'queued'
                check (status in ('queued', 'claimed', 'sent', 'failed', 'skipped')),
  claimed_at    timestamptz,
  attempts      integer not null default 0,
  last_error    text,
  created_at    timestamptz not null default now()
);
create index if not exists comms_outbox_queue_idx
  on crm.comms_outbox (workspace_id, status, created_at);
