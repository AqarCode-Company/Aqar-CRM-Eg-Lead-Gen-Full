create table crm.commercial_catalog_entries (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  kind text not null check (kind in ('product', 'service', 'package')),
  source_id text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, kind, source_id)
);

alter table crm.commercial_proposals
  add column internal_approved_at timestamptz,
  add column internal_approved_by text,
  add constraint commercial_proposal_approval_pair
    check ((internal_approved_at is null) = (internal_approved_by is null));
