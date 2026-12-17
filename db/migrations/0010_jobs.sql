-- 0010_jobs.sql
-- A queued extraction over his sites: one row per company, a cursor, counters, and a stop flag.
-- The work is done in small batches by repeated calls, so a run never sits inside one function
-- long enough to time out, and the stop control takes effect between two sites.
-- Rollback: 0010_jobs.down.sql.
create table if not exists crm.jobs (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  kind            text not null default 'extract_sites' check (kind in ('extract_sites')),
  status          text not null default 'queued'
                  check (status in ('queued', 'running', 'stopped', 'done', 'failed')),
  total           integer not null default 0,
  done            integer not null default 0,
  failed          integer not null default 0,
  skipped         integer not null default 0,
  proposals       integer not null default 0,
  per_domain_cap  integer not null default 1,
  stop_requested  boolean not null default false,
  last_error      text,
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists jobs_ws_idx on crm.jobs (workspace_id, created_at desc);

create table if not exists crm.job_items (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  job_id       text not null references crm.jobs(id) on delete cascade,
  company_id   text not null references crm.companies(id) on delete cascade,
  domain       text,
  position     integer not null default 0,
  status       text not null default 'pending'
               check (status in ('pending', 'running', 'done', 'failed', 'skipped')),
  proposals    integer not null default 0,
  error        text,
  started_at   timestamptz,
  finished_at  timestamptz
);
create index if not exists job_items_queue_idx on crm.job_items (job_id, status, position);
