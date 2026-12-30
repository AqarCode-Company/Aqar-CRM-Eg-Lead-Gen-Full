-- A delivery project may explicitly select the accepted proposal that defines its scope.
-- Existing projects stay unselected until an operator chooses a proposal.
-- Rollback: 0084_delivery_selected_proposal.down.sql after clearing selections.
alter table crm.commercial_proposals add constraint commercial_proposals_ws_opportunity_id_uq
  unique (workspace_id, opportunity_id, id);
alter table crm.delivery_projects
  add column selected_proposal_id text,
  add constraint delivery_projects_selected_proposal_opportunity_ck
    check (selected_proposal_id is null or opportunity_id is not null),
  add constraint delivery_projects_selected_proposal_fk
    foreign key (workspace_id, opportunity_id, selected_proposal_id)
    references crm.commercial_proposals (workspace_id, opportunity_id, id)
    on delete no action;
create index delivery_projects_selected_proposal_idx
  on crm.delivery_projects (workspace_id, selected_proposal_id) where selected_proposal_id is not null;
