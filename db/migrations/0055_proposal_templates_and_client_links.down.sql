-- Rollback of 0055_proposal_templates_and_client_links.sql.
--
-- Destructive: the templates and the links go. It refuses while a client's own decision is recorded,
-- because the name they typed is the evidence of who accepted and it is stored nowhere else but the
-- audit log.
do $$
begin
  if exists (select 1 from crm.commercial_proposals where decided_by_client_name is not null) then
    raise exception 'crm.commercial_proposals holds decisions made by clients; export them before rolling 0055 back';
  end if;
end $$;

alter table crm.commercial_proposals drop constraint if exists commercial_proposals_client_decision_ck;
alter table crm.commercial_proposals drop column if exists decided_by_client_name;
drop table if exists crm.commercial_proposal_links;
drop table if exists crm.commercial_proposal_templates;
