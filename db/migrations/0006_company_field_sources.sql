-- 0006_company_field_sources.sql
-- Where a value on a company came from, written in the same transaction as the change.
-- One row per field per application; a later change to the same field adds a row, it does not
-- overwrite, so the history stays. proposal_id ties a row to the approved proposal that wrote it.
-- Rollback: 0006_company_field_sources.down.sql (drops the table and loses the history).
create table if not exists crm.company_field_sources (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  company_id    text not null,
  field         text not null,
  value         text not null,
  source_url    text not null,
  quote         text not null,
  observed_at   timestamptz,
  proposal_id   text,
  applied_at    timestamptz not null default now()
);
create index if not exists company_field_sources_company_idx
  on crm.company_field_sources (workspace_id, company_id, field, applied_at desc);
create index if not exists company_field_sources_proposal_idx
  on crm.company_field_sources (workspace_id, proposal_id);
