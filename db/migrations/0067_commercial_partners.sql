-- Partner agreements and proposal attribution. No commission is earned by issuing a proposal.
create table if not exists crm.commercial_partners (
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  id text not null,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  commission_bps integer not null check (commission_bps between 0 and 10000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (workspace_id, id)
);
alter table crm.commercial_proposals add column if not exists partner_id text;
alter table crm.commercial_proposals add constraint commercial_proposals_partner_fk
  foreign key (workspace_id, partner_id) references crm.commercial_partners(workspace_id, id);
create table if not exists crm.proposal_partner_attributions (
  workspace_id text not null,
  proposal_id text not null,
  partner_id text not null,
  partner_name text not null,
  commission_bps integer not null check (commission_bps between 0 and 10000),
  attributed_at timestamptz not null,
  primary key (workspace_id, proposal_id),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade,
  foreign key (workspace_id, partner_id) references crm.commercial_partners(workspace_id, id)
);
