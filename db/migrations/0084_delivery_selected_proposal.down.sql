-- Disposable databases only. Clear selected proposal links explicitly before rollback.
do $$ begin
  if exists (select 1 from crm.delivery_projects where selected_proposal_id is not null) then
    raise exception 'Refusing rollback while selected delivery proposals exist';
  end if;
end $$;
drop index if exists crm.delivery_projects_selected_proposal_idx;
alter table crm.delivery_projects
  drop constraint delivery_projects_selected_proposal_fk,
  drop constraint delivery_projects_selected_proposal_opportunity_ck,
  drop column selected_proposal_id;
alter table crm.commercial_proposals drop constraint commercial_proposals_ws_opportunity_id_uq;
