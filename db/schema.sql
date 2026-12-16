-- AqarCode CRM data layer: PostgreSQL (Neon).
--
-- Mirrors the application's own document model one-to-one, with text ids kept
-- from the original Firestore documents so links, governorate grouping and
-- reference-data ids stay stable across the move. Every table is scoped to a
-- workspace (the Firebase Auth uid of its owner); the API enforces that scope.
--
-- The abandoned public.* tables from an earlier attempt are deliberately left
-- untouched; this schema is separate.

create schema if not exists crm;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

create table if not exists crm.users (
  id            text primary key,          -- Firebase Auth uid
  email         text,
  display_name  text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);

create table if not exists crm.workspaces (
  id             text primary key,         -- Firebase Auth uid of the owner
  owner_id       text not null,
  owner_email    text,
  owner_name     text,
  locale         text not null default 'ar',
  timezone       text not null default 'Africa/Cairo',
  page_size      integer not null default 50,
  seeded_version integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table if not exists crm.sectors (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  code           text not null,
  name_ar        text not null,
  name_en        text not null,
  sort_order     integer not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists sectors_ws_idx on crm.sectors (workspace_id, sort_order);

create table if not exists crm.countries (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  code           text not null,
  name_ar        text not null,
  name_en        text not null,
  currency       text not null,
  calling_code   text,
  timezone       text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists countries_ws_idx on crm.countries (workspace_id, code);

create table if not exists crm.regions (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  country_id      text not null,
  parent_id       text,
  level           text not null,           -- governorate | city | area
  name_ar         text not null,
  name_en         text not null,
  normalized_name text not null default '',
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists regions_ws_idx on crm.regions (workspace_id, level, parent_id);
create index if not exists regions_parent_idx on crm.regions (workspace_id, parent_id);

create table if not exists crm.pipeline_stages (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  sector_id    text not null,
  code         text not null,
  name_ar      text not null,
  name_en      text not null,
  position     integer not null default 0,
  outcome_type text not null default 'open',   -- open | won | lost | deferred
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists pipeline_stages_ws_idx on crm.pipeline_stages (workspace_id, sector_id, position);

create table if not exists crm.sources (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  code         text not null,
  name_ar      text not null,
  name_en      text not null,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists sources_ws_idx on crm.sources (workspace_id);

create table if not exists crm.tags (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  name_ar         text not null,
  name_en         text not null,
  normalized_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists tags_ws_idx on crm.tags (workspace_id, normalized_name);

-- ---------------------------------------------------------------------------
-- Core entities
-- ---------------------------------------------------------------------------

create table if not exists crm.companies (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  name_ar            text,
  name_en            text,
  normalized_name    text not null default '',
  sector_id          text not null,
  country_id         text not null,
  governorate_id     text,
  city_id            text,
  area_id            text,
  region_label       text,
  property_type      text,
  room_count         integer,
  address            text,
  phone              text,
  phone_e164         text,
  email              text,
  website            text,
  demo_url           text,
  website_status     text not null default 'none',
  source_id          text,
  tag_ids            text[] not null default '{}',
  current_stage_code text,
  last_contact_at    timestamptz,
  next_action        text,
  next_action_due_at timestamptz,
  notes              text,
  search_tokens      text[] not null default '{}',
  search_text        text not null default '',
  import_batch_id    text,
  is_deleted         boolean not null default false,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists companies_ws_active_idx on crm.companies (workspace_id, is_deleted);
create index if not exists companies_ws_updated_idx on crm.companies (workspace_id, updated_at desc, id);
create index if not exists companies_ws_name_idx on crm.companies (workspace_id, normalized_name);
create index if not exists companies_ws_phone_idx on crm.companies (workspace_id, phone_e164);
create index if not exists companies_ws_sector_idx on crm.companies (workspace_id, sector_id);
create index if not exists companies_ws_region_idx on crm.companies (workspace_id, governorate_id, city_id, area_id);
create index if not exists companies_ws_stage_idx on crm.companies (workspace_id, current_stage_code);
create index if not exists companies_ws_batch_idx on crm.companies (workspace_id, import_batch_id);

create table if not exists crm.contacts (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  company_id         text not null,
  full_name          text not null,
  job_title          text,
  phone              text,
  phone_e164         text,
  email              text,
  has_whatsapp       boolean not null default false,
  preferred_language text not null default 'ar',
  is_primary         boolean not null default false,
  notes              text,
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists contacts_ws_company_idx on crm.contacts (workspace_id, company_id);
create index if not exists contacts_ws_active_idx on crm.contacts (workspace_id, is_deleted);

create table if not exists crm.opportunities (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  company_id         text not null,
  company_name       text not null default '',
  sector_id          text not null,
  title              text not null,
  stage_code         text not null,
  stage_id           text,
  estimated_value    numeric,
  currency           text,
  probability        integer,
  lost_reason        text,
  deferred_until     timestamptz,
  next_action        text,
  next_action_due_at timestamptz,
  notes              text,
  status             text not null default 'open',
  import_batch_id    text,
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists opportunities_ws_active_idx on crm.opportunities (workspace_id, is_deleted);
create index if not exists opportunities_ws_updated_idx on crm.opportunities (workspace_id, updated_at desc, id);
create index if not exists opportunities_ws_company_idx on crm.opportunities (workspace_id, company_id);
create index if not exists opportunities_ws_stage_idx on crm.opportunities (workspace_id, stage_code);
create index if not exists opportunities_ws_status_idx on crm.opportunities (workspace_id, status);

create table if not exists crm.activities (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  company_id      text not null,
  company_name    text not null default '',
  contact_id      text,
  opportunity_id  text,
  type            text not null,
  summary         text not null default '',
  outcome         text,
  next_step       text,
  occurred_at     timestamptz not null default now(),
  due_at          timestamptz,
  completed_at    timestamptz,
  is_completed    boolean not null default false,
  import_batch_id text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists activities_ws_company_idx on crm.activities (workspace_id, company_id, occurred_at desc);
create index if not exists activities_ws_open_idx on crm.activities (workspace_id, is_completed);
create index if not exists activities_ws_due_idx on crm.activities (workspace_id, due_at);
create index if not exists activities_ws_occurred_idx on crm.activities (workspace_id, occurred_at desc, id);

create table if not exists crm.attachments (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  company_id     text not null,
  opportunity_id text,
  file_name      text not null,
  mime_type      text not null default 'application/octet-stream',
  size_bytes     integer not null default 0,
  external_url   text,
  notes          text,
  created_at     timestamptz not null default now()
);
create index if not exists attachments_ws_company_idx on crm.attachments (workspace_id, company_id);

-- ---------------------------------------------------------------------------
-- Imports
-- ---------------------------------------------------------------------------

create table if not exists crm.import_batches (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  source_type        text not null,
  file_name          text not null default '',
  file_hash          text not null default '',
  sheet_name         text,
  default_sector_id  text,
  default_country_id text,
  default_region_id  text,
  status             text not null default 'pending',
  total_rows         integer not null default 0,
  created_count      integer not null default 0,
  updated_count      integer not null default 0,
  skipped_count      integer not null default 0,
  error_count        integer not null default 0,
  undone_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists import_batches_ws_idx on crm.import_batches (workspace_id, created_at desc);

create table if not exists crm.import_rows (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  batch_id          text not null,
  row_index         integer not null default 0,
  status            text not null default 'pending',
  company_id        text,
  company_name      text,
  action_taken      text not null default '',
  previous_snapshot jsonb,
  error_message     text,
  warning_message   text,
  created_at        timestamptz not null default now()
);
create index if not exists import_rows_ws_batch_idx on crm.import_rows (workspace_id, batch_id, row_index);

create table if not exists crm.mapping_templates (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  name         text not null,
  mapping      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists mapping_templates_ws_idx on crm.mapping_templates (workspace_id);

-- ---------------------------------------------------------------------------
-- Views, tokens, audit
-- ---------------------------------------------------------------------------

create table if not exists crm.saved_views (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  name         text not null,
  entity       text not null,
  filters      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists saved_views_ws_idx on crm.saved_views (workspace_id, entity);

create table if not exists crm.api_tokens (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  label         text not null,
  token_prefix  text not null default '',
  token_hash    text not null,
  scopes        text[] not null default '{}',
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists api_tokens_ws_idx on crm.api_tokens (workspace_id, created_at desc);

create table if not exists crm.audit_logs (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  actor_type      text not null default 'user',
  actor_label     text not null default '',
  action          text not null,
  entity          text not null,
  entity_id       text not null default '',
  previous_values jsonb,
  new_values      jsonb,
  changed_fields  text[] not null default '{}',
  user_agent      text,
  created_at      timestamptz not null default now()
);
create index if not exists audit_logs_ws_entity_idx on crm.audit_logs (workspace_id, entity_id);
create index if not exists audit_logs_ws_created_idx on crm.audit_logs (workspace_id, created_at desc, id);
