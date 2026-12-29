-- Partner payout requests reserve earned commission. Payments are recorded manually.
-- Rollback: 0073_partner_settlements.down.sql (disposable databases only).
create table if not exists crm.partner_settlements (
  workspace_id text not null,
  id text not null,
  partner_id text not null,
  partner_name text not null check (char_length(btrim(partner_name)) between 1 and 160),
  request_reference text not null check (char_length(btrim(request_reference)) between 1 and 120),
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  status text not null check (status in ('pending', 'approved', 'rejected', 'paid')),
  requested_by text not null,
  requested_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  payment_reference text check (payment_reference is null or char_length(btrim(payment_reference)) between 1 and 120),
  paid_by text,
  paid_at timestamptz,
  primary key (workspace_id, id),
  foreign key (workspace_id) references crm.workspaces(id) on delete cascade,
  unique (workspace_id, request_reference),
  unique (workspace_id, payment_reference),
  foreign key (workspace_id, partner_id) references crm.commercial_partners(workspace_id, id),
  check ((status = 'pending' and reviewed_at is null and reviewed_by is null) or
         (status <> 'pending' and reviewed_at is not null and reviewed_by is not null)),
  check ((status = 'paid' and payment_reference is not null and paid_by is not null and paid_at is not null) or
         (status <> 'paid' and payment_reference is null and paid_by is null and paid_at is null))
);
create index if not exists partner_settlements_partner_idx on crm.partner_settlements(workspace_id, partner_id, requested_at);
