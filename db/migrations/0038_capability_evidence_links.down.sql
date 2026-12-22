-- Rollback for 0038_capability_evidence_links.sql.
delete from crm.competitor_evidence_links where capability_key is not null;

drop index if exists crm.competitor_evidence_ws_capability_uidx;

create unique index if not exists competitor_evidence_ws_unique
  on crm.competitor_evidence_links (workspace_id, source_id, entity_type, entity_id);

alter table crm.competitor_evidence_links drop column if exists capability_key;
