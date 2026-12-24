-- 0042_commercial_proposals.sql
-- The client-facing Commercial Proposal: one priced offer, with a lifecycle and a revision chain,
-- owned by the workspace.
--
-- It is not an assistant proposal (`crm.assistant_*`, an AI change suggestion) and not a website
-- pricing plan (`crm.website_pricing_plans`, the published price list). Those two are the inputs;
-- this is the document a client receives. docs/domain/commercial-proposal.md records the ownership
-- decision, and the canonical registry names it.
--
-- The quote is stored twice on purpose: `quote` is the exact document the client saw (lines, labels,
-- totals, notes), and the scalar columns are the same figures in queryable form. A proposal is a
-- snapshot: when the price list changes, an issued proposal keeps the prices it was issued at, and a
-- new revision is what carries the new ones.

create table if not exists crm.commercial_proposals (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  -- The number the client quotes back. Null while the proposal is a draft: a number nobody issued
  -- is a number nobody can look up.
  reference         text,
  client_name       text not null check (length(btrim(client_name)) between 1 and 160),
  company_id        text,
  tier_id           text not null,
  addon_ids         text[] not null default '{}'::text[],
  extra_pages       integer not null default 0 check (extra_pages between 0 and 200),
  currency          text not null default 'EGP' check (currency = 'EGP'),
  language          text not null default 'ar' check (language in ('ar', 'en')),
  discount_kind     text not null default 'none' check (discount_kind in ('none', 'percent', 'amount')),
  discount_value    numeric(12, 2),
  discount_reason   text,
  discount_actor    text,
  subtotal_egp      numeric(12, 2) not null check (subtotal_egp >= 0),
  discount_egp      numeric(12, 2) not null default 0 check (discount_egp >= 0),
  total_egp         numeric(12, 2) not null check (total_egp >= 0),
  monthly_egp       numeric(12, 2) check (monthly_egp is null or monthly_egp >= 0),
  yearly_egp        numeric(12, 2) check (yearly_egp is null or yearly_egp >= 0),
  validity_days     integer not null default 14 check (validity_days between 1 and 365),
  quote             jsonb not null,
  status            text not null default 'draft'
                    check (status in ('draft', 'issued', 'accepted', 'declined', 'superseded')),
  version           integer not null default 1 check (version > 0),
  supersedes_id     text,
  decision_reason   text,
  issued_at         timestamptz,
  decided_at        timestamptz,
  created_by        text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, id),
  -- The published figures and the document's own lines have to add up the same way the screen added
  -- them up. A stored total that disagrees with its own subtotal and discount is a wrong document.
  constraint commercial_proposals_total_ck check (total_egp = subtotal_egp - discount_egp),
  -- A discount with no reason and no name is an untraceable number, so the database refuses one.
  constraint commercial_proposals_discount_attribution_ck
    check (discount_kind = 'none'
      or (discount_value is not null and discount_value > 0
          and discount_reason is not null and btrim(discount_reason) <> ''
          and discount_actor is not null and btrim(discount_actor) <> '')),
  constraint commercial_proposals_no_discount_ck
    check (discount_kind <> 'none' or (discount_value is null and discount_egp = 0)),
  -- Draft means no number and no issue date; anything past draft has both.
  constraint commercial_proposals_reference_ck
    check ((status = 'draft' and reference is null and issued_at is null)
        or (status <> 'draft' and reference is not null and issued_at is not null)),
  constraint commercial_proposals_decided_ck
    check (status = 'superseded' or ((status in ('accepted', 'declined')) = (decided_at is not null))),
  constraint commercial_proposals_declined_reason_ck
    check (status <> 'declined' or (decision_reason is not null and btrim(decision_reason) <> '')),
  -- A revision has to name the proposal it revises.
  constraint commercial_proposals_version_ck
    check (version = 1 or supersedes_id is not null)
);

-- The optional company has to belong to the same workspace as the proposal, the way every other
-- cross-table link in this schema is enforced. A null company is not checked (MATCH SIMPLE).
alter table crm.commercial_proposals
  add constraint commercial_proposals_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  not valid;

-- A revision points at the proposal it replaces, in the same workspace.
alter table crm.commercial_proposals
  add constraint commercial_proposals_supersedes_fk
  foreign key (workspace_id, supersedes_id) references crm.commercial_proposals (workspace_id, id)
  not valid;

create index if not exists commercial_proposals_workspace_status_idx
  on crm.commercial_proposals (workspace_id, status, updated_at desc);
create index if not exists commercial_proposals_workspace_company_idx
  on crm.commercial_proposals (workspace_id, company_id);
-- One proposal per number per workspace, so an issued reference can never name two documents.
create unique index if not exists commercial_proposals_workspace_reference_uidx
  on crm.commercial_proposals (workspace_id, reference)
  where reference is not null;
-- One revision per proposal. Without this, two revise calls on the same proposal both create a
-- "next version", and neither is the successor: the chain forks and the client holds two numbers.
create unique index if not exists commercial_proposals_workspace_supersedes_uidx
  on crm.commercial_proposals (workspace_id, supersedes_id)
  where supersedes_id is not null;

-- The table is created in this migration and holds no rows, so validation is immediate; the
-- constraints are added NOT VALID first to keep the repository's staged-constraint pattern.
alter table crm.commercial_proposals validate constraint commercial_proposals_workspace_company_fk;
alter table crm.commercial_proposals validate constraint commercial_proposals_supersedes_fk;
