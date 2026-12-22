-- 0037_capability_evidence_links.sql
-- Evidence now says which capability it supports.
--
-- A service records several capability flags and one source may not substantiate all of them, so a
-- link that names only the service makes the same source look like support for every flag on that
-- row. The link carries the capability it supports, and coverage cites only the records behind its
-- own claim.
--
-- Existing rows are backfilled from the source the service recorded, which is the page its flags were
-- read from - the strongest statement the old data can support. Re-running is a no-op: a link that
-- already exists for the same service, source and capability is not written again.

alter table crm.competitor_evidence_links
  add column if not exists capability_key text;

-- One link per source, entity and capability. Unkeyed rows keep the uniqueness they had, because the
-- coalesce maps every null to the same value.
create unique index if not exists competitor_evidence_ws_capability_uidx
  on crm.competitor_evidence_links (workspace_id, source_id, entity_type, entity_id, coalesce(capability_key, ''));

drop index if exists crm.competitor_evidence_ws_unique;

insert into crm.competitor_evidence_links (id, workspace_id, source_id, entity_type, entity_id, capability_key)
select 'evl-' || md5(s.workspace_id || ':' || s.id || ':' || l.source_id || ':' || flags.key),
       s.workspace_id,
       l.source_id,
       'service',
       s.id,
       flags.key
  from crm.competitor_services s
  join crm.competitor_evidence_links l
    on l.workspace_id = s.workspace_id
   and l.entity_type = 'competitor'
   and l.entity_id = s.competitor_id
   and l.capability_key is null
  join crm.evidence_sources src
    on src.id = l.source_id
   and src.workspace_id = s.workspace_id
  cross join lateral jsonb_each(s.capability_flags) as flags(key, value)
 where s.source_url is not null
   and src.url = s.source_url
   and coalesce(flags.value ->> 'state', 'unknown') <> 'unknown'
   and not exists (
     select 1
       from crm.competitor_evidence_links existing
      where existing.workspace_id = s.workspace_id
        and existing.entity_type = 'service'
        and existing.entity_id = s.id
        and existing.source_id = l.source_id
        and existing.capability_key = flags.key
   );
