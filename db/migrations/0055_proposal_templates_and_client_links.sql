-- Proposal templates, and the private link a client opens to accept or decline an issued proposal.
--
--   * `crm.commercial_proposal_templates` keeps the choices of a repeated offer: the tier, the
--     add-ons, the extra pages and the language. It keeps no price. A proposal started from a
--     template is priced from the list published that day, like any other.
--   * `crm.commercial_proposal_links` is the right to open one issued proposal without an account.
--     The secret is never stored: `token_hash` is the SHA-256 of 32 random bytes, so a copy of this
--     table opens nothing. A link always expires, can be revoked, and a proposal has at most one that
--     is not revoked.
--   * `commercial_proposals.decided_by_client_name` is the name the client typed when they decided
--     through a link. Null means the owner recorded the decision, which is how every existing row
--     reads.
--
-- Both tables reach their parent through (workspace_id, id), so neither can point across workspaces.
-- Additive: two new tables and one nullable column. No existing row changes.
-- Rollback: 0055_proposal_templates_and_client_links.down.sql.

create table if not exists crm.commercial_proposal_templates (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  name text not null,
  tier_id text not null,
  addon_ids text[] not null default '{}'::text[],
  extra_pages integer not null default 0,
  language text not null default 'ar',
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commercial_proposal_templates_workspace_id_id_key unique (workspace_id, id),
  constraint commercial_proposal_templates_name_ck check (length(btrim(name)) between 1 and 120),
  constraint commercial_proposal_templates_pages_ck check (extra_pages between 0 and 200),
  constraint commercial_proposal_templates_language_ck check (language in ('ar', 'en'))
);

-- Two templates with one name cannot be told apart in a list. The index also serves the list.
create unique index if not exists commercial_proposal_templates_ws_name_uidx
  on crm.commercial_proposal_templates (workspace_id, lower(btrim(name)));

create table if not exists crm.commercial_proposal_links (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  proposal_id text not null,
  token_hash text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  constraint commercial_proposal_links_token_hash_key unique (token_hash),
  constraint commercial_proposal_links_token_hash_ck check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint commercial_proposal_links_expiry_ck check (expires_at > created_at),
  constraint commercial_proposal_links_opened_ck check ((first_opened_at is null) = (last_opened_at is null)),
  constraint commercial_proposal_links_workspace_proposal_fk
    foreign key (workspace_id, proposal_id) references crm.commercial_proposals (workspace_id, id) on delete cascade
);

-- One live link per proposal, so revoking it is enough to close the door.
create unique index if not exists commercial_proposal_links_one_active_uidx
  on crm.commercial_proposal_links (workspace_id, proposal_id)
  where revoked_at is null;

alter table crm.commercial_proposals
  add column if not exists decided_by_client_name text;

alter table crm.commercial_proposals
  add constraint commercial_proposals_client_decision_ck
  check (decided_by_client_name is null
      or (decided_at is not null and length(btrim(decided_by_client_name)) between 1 and 160)) not valid;
alter table crm.commercial_proposals validate constraint commercial_proposals_client_decision_ck;
