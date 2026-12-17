-- 0001_competitor_intelligence.sql
--
-- Competitor Management and Competitive Intelligence.
--
-- Competitors are NOT CRM companies: crm.companies holds prospect hotels, these tables hold the
-- vendors AqarCode competes with in the market. The two reach each other only through
-- crm.competitor_company_links, so no existing CRM row changes meaning.
--
-- Every table is scoped to a workspace (the Firebase Auth uid of its owner) exactly like the rest
-- of the schema, and the API scopes each statement by that uid, never by a value from the body.
--
-- Forward-only. The matching down file documents the rollback and is not run automatically.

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
-- reuse the same history, row errors and undo without a second engine.
--
-- The column is nullable with no default, and existing rows are backfilled explicitly. That is the
-- shape this migration was actually run against production in on 2026-12-17: a NOT NULL default on
-- a table with history forces a rewrite and hides the fact that the backfill is an assumption.
alter table crm.import_batches add column if not exists entity_type text;
alter table crm.import_rows    add column if not exists entity_type text;
update crm.import_batches set entity_type = 'company' where entity_type is null;
update crm.import_rows    set entity_type = 'company' where entity_type is null;
create index if not exists import_batches_entity_type_idx
  on crm.import_batches (workspace_id, entity_type);

insert into crm.schema_migrations (version, note)
values ('0001_competitor_intelligence', 'competitor module tables, evidence, intelligence and import discriminator')
on conflict (version) do nothing;
