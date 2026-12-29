-- Disposable databases only. This removes the recorded proposal-to-opportunity links.
drop index if exists crm.commercial_proposals_ws_opportunity_idx;
alter table crm.commercial_proposals drop constraint if exists commercial_proposals_opportunity_fk;
alter table crm.commercial_proposals drop constraint if exists commercial_proposals_opportunity_company_ck;
alter table crm.commercial_proposals drop column if exists opportunity_id;
drop index if exists crm.opportunities_ws_company_id_uidx;
