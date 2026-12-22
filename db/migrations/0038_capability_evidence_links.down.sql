-- WARNING: This rollback permanently removes capability-keyed evidence links.
-- It is intended only for disposable databases. Export any needed links before running it.
-- The operator must explicitly clear the keyed links first; this migration refuses to delete them.
do $$
begin
  if exists (
    select 1
      from crm.competitor_evidence_links
     where capability_key is not null
  ) then
    raise exception 'Rollback 0038 refused: capability-keyed evidence links exist. Export and explicitly clear them only on a disposable database, then retry.';
  end if;
end
$$;

drop index if exists crm.competitor_evidence_ws_capability_uidx;

create unique index if not exists competitor_evidence_ws_unique
  on crm.competitor_evidence_links (workspace_id, source_id, entity_type, entity_id);

alter table crm.competitor_evidence_links drop column if exists capability_key;
