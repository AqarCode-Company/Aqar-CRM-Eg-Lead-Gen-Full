-- Fixed, tax-exclusive EGP installment terms for an accepted proposal.
create table if not exists crm.proposal_installments (
  workspace_id text not null,
  proposal_id text not null,
  position integer not null check (position between 1 and 24),
  due_date date not null,
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, proposal_id, position),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade
);
