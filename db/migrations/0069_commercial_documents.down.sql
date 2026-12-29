-- Disposable databases only. This removes issued commercial document snapshots.
drop table if exists crm.commercial_documents;
drop index if exists crm.proposal_collection_entries_proposal_id_uidx;
