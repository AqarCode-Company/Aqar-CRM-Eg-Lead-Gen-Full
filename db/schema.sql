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

-- ---------------------------------------------------------------------------
-- Competitor intelligence (mirrors db/migrations/0001_competitor_intelligence.sql)
--
-- Kept here so a fresh install and a migrated database end up identical. The migration file is
-- the source of truth for an existing database; this is the baseline snapshot.
-- ---------------------------------------------------------------------------
create schema if not exists crm;

-- Ledger of applied migrations, so a database can be inspected without guessing.
create table if not exists crm.schema_migrations (
  version    text primary key,
  applied_at timestamptz not null default now(),
  note       text
);

-- ---------------------------------------------------------------------------
-- Competitors
-- ---------------------------------------------------------------------------

create table if not exists crm.competitors (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  name_ar           text,
  name_en           text,
  display_name      text not null,
  normalized_name   text not null default '',
  competitor_type   text not null default 'other',   -- agency | saas_local | saas_foreign | freelancer | reseller | other
  classification    text not null default 'direct',  -- direct | indirect | substitute
  positioning       text,
  status            text not null default 'active',  -- active | watch | archived
  city              text,
  country_code      text,
  website           text,
  notes             text,
  last_verified_at  timestamptz,
  search_text       text not null default '',
  search_tokens     text[] not null default '{}',
  import_batch_id   text,
  is_deleted        boolean not null default false,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index if not exists competitors_ws_name_uidx
  on crm.competitors (workspace_id, normalized_name) where is_deleted = false;
create index if not exists competitors_ws_status_idx on crm.competitors (workspace_id, status);
create index if not exists competitors_ws_type_idx on crm.competitors (workspace_id, competitor_type);
create index if not exists competitors_ws_updated_idx on crm.competitors (workspace_id, updated_at desc, id);
create index if not exists competitors_ws_batch_idx on crm.competitors (workspace_id, import_batch_id);

create table if not exists crm.competitor_services (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  competitor_id      text not null references crm.competitors(id) on delete cascade,
  name_ar            text,
  name_en            text,
  category           text,
  description        text,
  target_audience    text,
  delivery_model     text,
  markets            text[] not null default '{}',
  features           jsonb not null default '[]'::jsonb,
  differentiators    text,
  pricing_model      text,
  capability_flags   jsonb not null default '{}'::jsonb,
  source_url         text,
  verified_at        timestamptz,
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists competitor_services_ws_comp_idx
  on crm.competitor_services (workspace_id, competitor_id, sort_order);

create table if not exists crm.competitor_market_presence (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  competitor_id     text not null references crm.competitors(id) on delete cascade,
  country_id        text,
  governorate_id    text,
  city_id           text,
  area_id           text,
  business_segment  text,
  property_category text,
  customer_segment  text,
  source_url        text,
  observed_at       timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists competitor_presence_ws_comp_idx
  on crm.competitor_market_presence (workspace_id, competitor_id);
create index if not exists competitor_presence_ws_region_idx
  on crm.competitor_market_presence (workspace_id, governorate_id, city_id);

create table if not exists crm.competitor_digital_presence (
  id                  text primary key,
  workspace_id        text not null references crm.workspaces(id) on delete cascade,
  competitor_id       text not null references crm.competitors(id) on delete cascade,
  website_status      text not null default 'unknown', -- none | outdated | active | ota_only | unknown
  has_booking_engine  text not null default 'unknown', -- yes | partial | no | unknown
  online_payment      text not null default 'unknown',
  partial_payment     text not null default 'unknown',
  guest_portal        text not null default 'unknown',
  mobile_app          text not null default 'unknown',
  channel_manager     text not null default 'unknown',
  social              jsonb not null default '{}'::jsonb,
  seo_notes           text,
  mobile_notes        text,
  booking_flow_notes  text,
  source_url          text,
  observed_at         timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists competitor_digital_ws_comp_idx
  on crm.competitor_digital_presence (workspace_id, competitor_id, observed_at desc);

create table if not exists crm.competitor_tech_claims (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  competitor_id  text not null references crm.competitors(id) on delete cascade,
  claim          text not null,
  category       text,
  source_url     text not null,
  observed_at    timestamptz not null default now(),
  confidence     text not null default 'medium', -- low | medium | high
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists competitor_tech_ws_comp_idx
  on crm.competitor_tech_claims (workspace_id, competitor_id);

-- Pricing is a history, never an overwrite: a new observation is a new row.
create table if not exists crm.competitor_pricing_observations (
  id                  text primary key,
  workspace_id        text not null references crm.workspaces(id) on delete cascade,
  competitor_id       text not null references crm.competitors(id) on delete cascade,
  service_id          text references crm.competitor_services(id) on delete set null,
  pricing_model       text,
  package_name        text,
  amount_min          numeric(14, 2),
  amount_max          numeric(14, 2),
  currency            text,
  billing_period      text,
  conditions          text,
  raw_text            text,
  source_url          text,
  observed_at         timestamptz not null default now(),
  verification_status text not null default 'unverified', -- unverified | verified | stale
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists competitor_pricing_ws_comp_idx
  on crm.competitor_pricing_observations (workspace_id, competitor_id, observed_at desc);

create table if not exists crm.competitor_reviews (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  competitor_id     text not null references crm.competitors(id) on delete cascade,
  platform          text not null,
  rating            numeric(2, 1),
  review_count      integer,
  review_date       date,
  review_url        text,
  positive_themes   text[] not null default '{}',
  negative_themes   text[] not null default '{}',
  pain_points       text[] not null default '{}',
  notes             text,
  observed_at       timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists competitor_reviews_ws_comp_idx
  on crm.competitor_reviews (workspace_id, competitor_id, observed_at desc);

-- ---------------------------------------------------------------------------
-- Evidence
-- ---------------------------------------------------------------------------

-- Named evidence_sources, not sources: crm.sources already holds the lead-source reference data.
create table if not exists crm.evidence_sources (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  url          text not null,
  title        text,
  source_type  text,   -- competitor_page | product_page | news | reddit | job_post | sector_analysis | other
  publisher    text,
  fetched_at   timestamptz,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists evidence_sources_ws_url_uidx
  on crm.evidence_sources (workspace_id, url);

create table if not exists crm.competitor_evidence_links (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  source_id    text not null references crm.evidence_sources(id) on delete cascade,
  entity_type  text not null,   -- competitor | service | presence | digital | pricing | review | need | pain | finding
  entity_id    text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists competitor_evidence_ws_unique
  on crm.competitor_evidence_links (workspace_id, source_id, entity_type, entity_id);
create index if not exists competitor_evidence_ws_entity_idx
  on crm.competitor_evidence_links (workspace_id, entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Relationship to the CRM
-- ---------------------------------------------------------------------------

create table if not exists crm.competitor_company_links (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  competitor_id     text not null references crm.competitors(id) on delete cascade,
  company_id        text not null references crm.companies(id) on delete cascade,
  relationship_type text not null default 'same_business', -- same_business | partner | reseller | former_client | other
  confidence        text not null default 'medium',
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index if not exists competitor_company_ws_unique
  on crm.competitor_company_links (workspace_id, competitor_id, company_id);
create index if not exists competitor_company_ws_company_idx
  on crm.competitor_company_links (workspace_id, company_id);

-- ---------------------------------------------------------------------------
-- Market intelligence
-- ---------------------------------------------------------------------------

create table if not exists crm.market_needs (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  need           text not null,
  requested_by   text,
  evidence_quote text,
  source_id      text references crm.evidence_sources(id) on delete set null,
  covered_by     text,
  gap            text,
  severity       text not null default 'medium', -- low | medium | high
  status         text not null default 'open',   -- open | covered | dropped
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists market_needs_ws_status_idx on crm.market_needs (workspace_id, status);

create table if not exists crm.market_pains (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  pain         text not null,
  quote        text,
  source_id    text references crm.evidence_sources(id) on delete set null,
  source_type  text,
  occurrences  integer not null default 1,
  cost_impact  text,
  our_answer   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists market_pains_ws_idx on crm.market_pains (workspace_id);

-- A finding is a recommendation, never a verified opportunity: converting one into a real
-- opportunity is an explicit user action, recorded here.
create table if not exists crm.competitor_findings (
  id                        text primary key,
  workspace_id              text not null references crm.workspaces(id) on delete cascade,
  kind                      text not null default 'gap', -- gap | pain | positioning | opportunity
  title                     text not null,
  detail                    text,
  competitor_id             text references crm.competitors(id) on delete set null,
  company_id                text references crm.companies(id) on delete set null,
  suggested_service         text,
  evidence_source_ids       text[] not null default '{}',
  confidence                text not null default 'medium', -- low | medium | high
  status                    text not null default 'new',    -- new | reviewing | approved | rejected | converted
  converted_opportunity_id  text,
  reviewed_at               timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index if not exists competitor_findings_ws_status_idx
  on crm.competitor_findings (workspace_id, status, created_at desc);
create index if not exists competitor_findings_ws_competitor_idx
  on crm.competitor_findings (workspace_id, competitor_id);

-- ---------------------------------------------------------------------------
-- Import pipeline reuse
-- ---------------------------------------------------------------------------

-- The existing batch tables are company-shaped; an entity discriminator lets competitor imports
-- reuse the same history, row errors and undo without a second engine. Additive and defaulted, so
-- every existing row stays a company import.
alter table crm.import_batches add column if not exists entity_type text not null default 'company';
alter table crm.import_rows    add column if not exists entity_type text not null default 'company';
create index if not exists import_batches_ws_entity_idx
  on crm.import_batches (workspace_id, entity_type, created_at desc);


-- Shared API abuse controls (one row per authenticated workspace and protected action).
create table if not exists crm.api_rate_limits (
  workspace_id      text not null,
  action            text not null check (action in ('email-send', 'sheets-fetch')),
  window_started_at timestamptz not null,
  request_count     integer not null check (request_count >= 0),
  updated_at        timestamptz not null default now(),
  primary key (workspace_id, action)
);
