-- Disposable databases only. Removes catalog entries and internal approval history.
alter table crm.commercial_proposals drop constraint if exists commercial_proposal_approval_pair;
alter table crm.commercial_proposals drop column if exists internal_approved_at, drop column if exists internal_approved_by;
drop table if exists crm.commercial_catalog_entries;
