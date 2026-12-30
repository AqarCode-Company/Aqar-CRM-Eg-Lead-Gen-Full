-- Native commercial offerings complement the existing published website-price references.
-- Proposal links retain the exact offering identity while the proposal keeps its priced snapshot.
alter table crm.commercial_catalog_entries
  alter column source_id drop not null,
  add column name_ar text,
  add column name_en text,
  add column price_egp numeric(12,2),
  add column billing_unit text,
  add constraint commercial_catalog_native_ck check (
    (source_id is not null and name_ar is null and name_en is null and price_egp is null and billing_unit is null)
    or (source_id is null and name_ar is not null and length(btrim(name_ar)) between 1 and 160
      and name_en is not null and length(btrim(name_en)) between 1 and 160
      and price_egp is not null and price_egp >= 0
      and billing_unit is not null and billing_unit in ('per_project', 'per_month', 'per_year'))
  ),
  add constraint commercial_catalog_workspace_id_uq unique (workspace_id, id);

create table crm.commercial_proposal_catalog_lines (
  workspace_id text not null,
  proposal_id text not null,
  catalog_entry_id text not null,
  position integer not null check (position >= 0),
  constraint commercial_proposal_catalog_lines_pk primary key (workspace_id, proposal_id, position),
  constraint commercial_proposal_catalog_lines_entry_uq unique (workspace_id, proposal_id, catalog_entry_id),
  constraint commercial_proposal_catalog_lines_proposal_fk foreign key (workspace_id, proposal_id)
    references crm.commercial_proposals(workspace_id, id) on delete cascade,
  constraint commercial_proposal_catalog_lines_entry_fk foreign key (workspace_id, catalog_entry_id)
    references crm.commercial_catalog_entries(workspace_id, id)
);
create index commercial_proposal_catalog_lines_entry_idx
  on crm.commercial_proposal_catalog_lines(workspace_id, catalog_entry_id);
