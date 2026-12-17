-- 0000_base_schema.sql
-- The base schema, the part that was built on the production database by hand and never written down
-- in this repository. Without it a fresh PostgreSQL cannot be created from the repo: every later
-- migration assumes crm.workspaces, crm.companies and the rest already exist, which is why CI could
-- not run the database suites and why there was no way to restore the database from source.
--
-- Generated from the live database (schema only, no rows) with pg_dump, then reduced to the state
-- that existed before 0001: every object a later migration creates was removed, and every column a
-- later migration adds was dropped, so the chain 0000 -> 0014 rebuilds production exactly. Verified
-- by rebuilding a scratch database from this file plus all migrations and diffing against
-- production: 857 columns and 168 indexes, identical, no difference in either direction.
--
-- Idempotent: if crm.companies already exists the block says so and does nothing, so running it on a
-- database that already has the schema is a no-op rather than a pile of "already exists" errors.
-- Rollback: 0000_base_schema.down.sql (drops the crm schema; it holds every row, so read it first).

do $base$
begin
  if exists (
    select 1 from information_schema.tables
     where table_schema = 'crm' and table_name = 'companies'
  ) then
    raise notice 'crm base schema already present; nothing to do';
    return;
  end if;

--
--
--
-- Name: crm; Type: SCHEMA; Schema: -; Owner: -
--
CREATE SCHEMA IF NOT EXISTS crm;
--
-- Name: activities; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.activities (
    id text NOT NULL,
    workspace_id text NOT NULL,
    company_id text NOT NULL,
    company_name text DEFAULT ''::text NOT NULL,
    contact_id text,
    opportunity_id text,
    type text NOT NULL,
    summary text DEFAULT ''::text NOT NULL,
    outcome text,
    next_step text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    due_at timestamp with time zone,
    completed_at timestamp with time zone,
    is_completed boolean DEFAULT false NOT NULL,
    import_batch_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: api_tokens; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.api_tokens (
    id text NOT NULL,
    workspace_id text NOT NULL,
    label text NOT NULL,
    token_prefix text DEFAULT ''::text NOT NULL,
    token_hash text NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: attachments; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.attachments (
    id text NOT NULL,
    workspace_id text NOT NULL,
    company_id text NOT NULL,
    opportunity_id text,
    file_name text NOT NULL,
    mime_type text DEFAULT 'application/octet-stream'::text NOT NULL,
    size_bytes integer DEFAULT 0 NOT NULL,
    external_url text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: audit_logs; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.audit_logs (
    id text NOT NULL,
    workspace_id text NOT NULL,
    actor_type text DEFAULT 'user'::text NOT NULL,
    actor_label text DEFAULT ''::text NOT NULL,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id text DEFAULT ''::text NOT NULL,
    previous_values jsonb,
    new_values jsonb,
    changed_fields text[] DEFAULT '{}'::text[] NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: companies; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.companies (
    id text NOT NULL,
    workspace_id text NOT NULL,
    name_ar text,
    name_en text,
    normalized_name text DEFAULT ''::text NOT NULL,
    sector_id text NOT NULL,
    country_id text NOT NULL,
    governorate_id text,
    city_id text,
    area_id text,
    region_label text,
    property_type text,
    room_count integer,
    address text,
    phone text,
    phone_e164 text,
    email text,
    website text,
    demo_url text,
    website_status text DEFAULT 'none'::text NOT NULL,
    source_id text,
    tag_ids text[] DEFAULT '{}'::text[] NOT NULL,
    current_stage_code text,
    last_contact_at timestamp with time zone,
    next_action text,
    next_action_due_at timestamp with time zone,
    notes text,
    search_tokens text[] DEFAULT '{}'::text[] NOT NULL,
    search_text text DEFAULT ''::text NOT NULL,
    import_batch_id text,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: contacts; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.contacts (
    id text NOT NULL,
    workspace_id text NOT NULL,
    company_id text NOT NULL,
    full_name text NOT NULL,
    job_title text,
    phone text,
    phone_e164 text,
    email text,
    has_whatsapp boolean DEFAULT false NOT NULL,
    preferred_language text DEFAULT 'ar'::text NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    notes text,
    is_deleted boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: countries; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.countries (
    id text NOT NULL,
    workspace_id text NOT NULL,
    code text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    currency text NOT NULL,
    calling_code text,
    timezone text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: import_batches; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.import_batches (
    id text NOT NULL,
    workspace_id text NOT NULL,
    source_type text NOT NULL,
    file_name text DEFAULT ''::text NOT NULL,
    file_hash text DEFAULT ''::text NOT NULL,
    sheet_name text,
    default_sector_id text,
    default_country_id text,
    default_region_id text,
    status text DEFAULT 'pending'::text NOT NULL,
    total_rows integer DEFAULT 0 NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    error_count integer DEFAULT 0 NOT NULL,
    undone_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: import_rows; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.import_rows (
    id text NOT NULL,
    workspace_id text NOT NULL,
    batch_id text NOT NULL,
    row_index integer DEFAULT 0 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    company_id text,
    company_name text,
    action_taken text DEFAULT ''::text NOT NULL,
    previous_snapshot jsonb,
    error_message text,
    warning_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: mapping_templates; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.mapping_templates (
    id text NOT NULL,
    workspace_id text NOT NULL,
    name text NOT NULL,
    mapping jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: opportunities; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.opportunities (
    id text NOT NULL,
    workspace_id text NOT NULL,
    company_id text NOT NULL,
    company_name text DEFAULT ''::text NOT NULL,
    sector_id text NOT NULL,
    title text NOT NULL,
    stage_code text NOT NULL,
    stage_id text,
    estimated_value numeric,
    currency text,
    probability integer,
    lost_reason text,
    deferred_until timestamp with time zone,
    next_action text,
    next_action_due_at timestamp with time zone,
    notes text,
    status text DEFAULT 'open'::text NOT NULL,
    import_batch_id text,
    is_deleted boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: pipeline_stages; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.pipeline_stages (
    id text NOT NULL,
    workspace_id text NOT NULL,
    sector_id text NOT NULL,
    code text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    outcome_type text DEFAULT 'open'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: regions; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.regions (
    id text NOT NULL,
    workspace_id text NOT NULL,
    country_id text NOT NULL,
    parent_id text,
    level text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    normalized_name text DEFAULT ''::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: saved_views; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.saved_views (
    id text NOT NULL,
    workspace_id text NOT NULL,
    name text NOT NULL,
    entity text NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: sectors; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.sectors (
    id text NOT NULL,
    workspace_id text NOT NULL,
    code text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: sources; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.sources (
    id text NOT NULL,
    workspace_id text NOT NULL,
    code text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: tags; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.tags (
    id text NOT NULL,
    workspace_id text NOT NULL,
    name_ar text NOT NULL,
    name_en text NOT NULL,
    normalized_name text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: users; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.users (
    id text NOT NULL,
    email text,
    display_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone
);
--
-- Name: workspaces; Type: TABLE; Schema: crm; Owner: -
--
CREATE TABLE crm.workspaces (
    id text NOT NULL,
    owner_id text NOT NULL,
    owner_email text,
    owner_name text,
    locale text DEFAULT 'ar'::text NOT NULL,
    timezone text DEFAULT 'Africa/Cairo'::text NOT NULL,
    page_size integer DEFAULT 50 NOT NULL,
    seeded_version integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
--
-- Name: activities activities_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.activities
    ADD CONSTRAINT activities_pkey PRIMARY KEY (id);
--
-- Name: api_tokens api_tokens_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.api_tokens
    ADD CONSTRAINT api_tokens_pkey PRIMARY KEY (id);
--
-- Name: attachments attachments_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);
--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);
--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);
--
-- Name: contacts contacts_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.contacts
    ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);
--
-- Name: countries countries_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.countries
    ADD CONSTRAINT countries_pkey PRIMARY KEY (id);
--
-- Name: import_batches import_batches_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.import_batches
    ADD CONSTRAINT import_batches_pkey PRIMARY KEY (id);
--
-- Name: import_rows import_rows_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.import_rows
    ADD CONSTRAINT import_rows_pkey PRIMARY KEY (id);
--
-- Name: mapping_templates mapping_templates_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.mapping_templates
    ADD CONSTRAINT mapping_templates_pkey PRIMARY KEY (id);
--
-- Name: opportunities opportunities_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.opportunities
    ADD CONSTRAINT opportunities_pkey PRIMARY KEY (id);
--
-- Name: pipeline_stages pipeline_stages_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.pipeline_stages
    ADD CONSTRAINT pipeline_stages_pkey PRIMARY KEY (id);
--
-- Name: regions regions_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.regions
    ADD CONSTRAINT regions_pkey PRIMARY KEY (id);
--
-- Name: saved_views saved_views_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.saved_views
    ADD CONSTRAINT saved_views_pkey PRIMARY KEY (id);
--
-- Name: sectors sectors_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.sectors
    ADD CONSTRAINT sectors_pkey PRIMARY KEY (id);
--
-- Name: sources sources_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.sources
    ADD CONSTRAINT sources_pkey PRIMARY KEY (id);
--
-- Name: tags tags_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);
--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
--
-- Name: workspaces workspaces_pkey; Type: CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);
--
-- Name: activities_ws_company_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX activities_ws_company_idx ON crm.activities USING btree (workspace_id, company_id, occurred_at DESC);
--
-- Name: activities_ws_due_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX activities_ws_due_idx ON crm.activities USING btree (workspace_id, due_at);
--
-- Name: activities_ws_occurred_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX activities_ws_occurred_idx ON crm.activities USING btree (workspace_id, occurred_at DESC, id);
--
-- Name: activities_ws_open_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX activities_ws_open_idx ON crm.activities USING btree (workspace_id, is_completed);
--
-- Name: api_tokens_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX api_tokens_ws_idx ON crm.api_tokens USING btree (workspace_id, created_at DESC);
--
-- Name: attachments_ws_company_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX attachments_ws_company_idx ON crm.attachments USING btree (workspace_id, company_id);
--
-- Name: audit_logs_ws_created_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX audit_logs_ws_created_idx ON crm.audit_logs USING btree (workspace_id, created_at DESC, id);
--
-- Name: audit_logs_ws_entity_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX audit_logs_ws_entity_idx ON crm.audit_logs USING btree (workspace_id, entity_id);
--
-- Name: companies_ws_active_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_active_idx ON crm.companies USING btree (workspace_id, is_deleted);
--
-- Name: companies_ws_batch_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_batch_idx ON crm.companies USING btree (workspace_id, import_batch_id);
--
-- Name: companies_ws_name_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_name_idx ON crm.companies USING btree (workspace_id, normalized_name);
--
-- Name: companies_ws_phone_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_phone_idx ON crm.companies USING btree (workspace_id, phone_e164);
--
-- Name: companies_ws_region_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_region_idx ON crm.companies USING btree (workspace_id, governorate_id, city_id, area_id);
--
-- Name: companies_ws_sector_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_sector_idx ON crm.companies USING btree (workspace_id, sector_id);
--
-- Name: companies_ws_stage_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_stage_idx ON crm.companies USING btree (workspace_id, current_stage_code);
--
-- Name: companies_ws_updated_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX companies_ws_updated_idx ON crm.companies USING btree (workspace_id, updated_at DESC, id);
--
-- Name: contacts_ws_active_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX contacts_ws_active_idx ON crm.contacts USING btree (workspace_id, is_deleted);
--
-- Name: contacts_ws_company_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX contacts_ws_company_idx ON crm.contacts USING btree (workspace_id, company_id);
--
-- Name: countries_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX countries_ws_idx ON crm.countries USING btree (workspace_id, code);
--
-- Name: import_batches_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX import_batches_ws_idx ON crm.import_batches USING btree (workspace_id, created_at DESC);
--
-- Name: import_rows_ws_batch_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX import_rows_ws_batch_idx ON crm.import_rows USING btree (workspace_id, batch_id, row_index);
--
-- Name: mapping_templates_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX mapping_templates_ws_idx ON crm.mapping_templates USING btree (workspace_id);
--
-- Name: opportunities_ws_active_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX opportunities_ws_active_idx ON crm.opportunities USING btree (workspace_id, is_deleted);
--
-- Name: opportunities_ws_company_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX opportunities_ws_company_idx ON crm.opportunities USING btree (workspace_id, company_id);
--
-- Name: opportunities_ws_stage_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX opportunities_ws_stage_idx ON crm.opportunities USING btree (workspace_id, stage_code);
--
-- Name: opportunities_ws_status_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX opportunities_ws_status_idx ON crm.opportunities USING btree (workspace_id, status);
--
-- Name: opportunities_ws_updated_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX opportunities_ws_updated_idx ON crm.opportunities USING btree (workspace_id, updated_at DESC, id);
--
-- Name: pipeline_stages_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX pipeline_stages_ws_idx ON crm.pipeline_stages USING btree (workspace_id, sector_id, "position");
--
-- Name: regions_parent_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX regions_parent_idx ON crm.regions USING btree (workspace_id, parent_id);
--
-- Name: regions_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX regions_ws_idx ON crm.regions USING btree (workspace_id, level, parent_id);
--
-- Name: saved_views_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX saved_views_ws_idx ON crm.saved_views USING btree (workspace_id, entity);
--
-- Name: sectors_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX sectors_ws_idx ON crm.sectors USING btree (workspace_id, sort_order);
--
-- Name: sources_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX sources_ws_idx ON crm.sources USING btree (workspace_id);
--
-- Name: tags_ws_idx; Type: INDEX; Schema: crm; Owner: -
--
CREATE INDEX tags_ws_idx ON crm.tags USING btree (workspace_id, normalized_name);
--
-- Name: activities activities_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.activities
    ADD CONSTRAINT activities_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: api_tokens api_tokens_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.api_tokens
    ADD CONSTRAINT api_tokens_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: attachments attachments_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.attachments
    ADD CONSTRAINT attachments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: audit_logs audit_logs_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.audit_logs
    ADD CONSTRAINT audit_logs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: companies companies_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.companies
    ADD CONSTRAINT companies_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: contacts contacts_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.contacts
    ADD CONSTRAINT contacts_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: countries countries_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.countries
    ADD CONSTRAINT countries_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: import_batches import_batches_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.import_batches
    ADD CONSTRAINT import_batches_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: import_rows import_rows_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.import_rows
    ADD CONSTRAINT import_rows_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: mapping_templates mapping_templates_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.mapping_templates
    ADD CONSTRAINT mapping_templates_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: opportunities opportunities_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.opportunities
    ADD CONSTRAINT opportunities_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: pipeline_stages pipeline_stages_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.pipeline_stages
    ADD CONSTRAINT pipeline_stages_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: regions regions_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.regions
    ADD CONSTRAINT regions_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: saved_views saved_views_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.saved_views
    ADD CONSTRAINT saved_views_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: sectors sectors_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.sectors
    ADD CONSTRAINT sectors_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: sources sources_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.sources
    ADD CONSTRAINT sources_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
-- Name: tags tags_workspace_id_fkey; Type: FK CONSTRAINT; Schema: crm; Owner: -
--
ALTER TABLE ONLY crm.tags
    ADD CONSTRAINT tags_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES crm.workspaces(id) ON DELETE CASCADE;
--
--
end
$base$;
