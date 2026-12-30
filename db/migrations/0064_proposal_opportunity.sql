-- Associate a commercial proposal with the opportunity it prices.
-- Existing proposals remain unlinked until an operator chooses an opportunity.
-- Rollback: 0064_proposal_opportunity.down.sql (disposable databases only).
alter table crm.commercial_proposals add column if not exists opportunity_id text;
create unique index if not exists opportunities_ws_company_id_uidx
  on crm.opportunities (workspace_id, company_id, id);
alter table crm.commercial_proposals add constraint commercial_proposals_opportunity_company_ck
  check (opportunity_id is null or company_id is not null);
alter table crm.commercial_proposals add constraint commercial_proposals_opportunity_fk
  foreign key (workspace_id, company_id, opportunity_id) references crm.opportunities (workspace_id, company_id, id)
  on delete set null (opportunity_id);
create index if not exists commercial_proposals_ws_opportunity_idx
  on crm.commercial_proposals (workspace_id, opportunity_id) where opportunity_id is not null;
