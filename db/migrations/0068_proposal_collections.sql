-- Manual records of net EGP collections and refunds allocated to a proposal.
-- These entries do not initiate transfers or represent tax invoices.
create table if not exists crm.proposal_collection_entries (
  workspace_id text not null,
  id text not null,
  proposal_id text not null,
  kind text not null check (kind in ('collection', 'refund')),
  amount_piasters bigint not null check (amount_piasters > 0 and amount_piasters <= 999999999999),
  reference text not null check (char_length(btrim(reference)) between 1 and 120),
  recorded_by text not null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, reference),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade
);
create index if not exists proposal_collection_entries_ws_proposal_idx
  on crm.proposal_collection_entries (workspace_id, proposal_id);
