-- Disposable databases only. This removes partner agreements and attribution history.
drop table if exists crm.proposal_partner_attributions;
alter table crm.commercial_proposals drop constraint if exists commercial_proposals_partner_fk;
alter table crm.commercial_proposals drop column if exists partner_id;
drop table if exists crm.commercial_partners;
