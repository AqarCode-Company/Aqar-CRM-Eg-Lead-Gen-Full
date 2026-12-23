-- Seed rows carried shared constant ids: every workspace that seeded itself wrote `sec_hotels`,
-- `ctr_eg`, `eg_gov_cairo`, `stg_hotels_new`, `src_import` and `tag_chain`. `crm.*` primary keys are
-- `id` alone, so the first workspace to seed owned those ids and `api/_lib/db.ts` refused the next
-- workspace's insert with WORKSPACE_CONFLICT: the bootstrap failed and the user was left on the
-- error screen. New workspaces now seed `<workspace_id>_<seed_id>` (`seedDocumentId` in
-- `apps/growth-operations/features/crm/seedService.ts`). This migration rewrites the workspaces
-- that were seeded before that change.
--
-- The seed rows are generic - the same six sectors, two countries, eighty-one regions, stages,
-- sources and tags for everybody - so a copy belongs to every workspace that *uses* one, not just
-- to the workspace that happens to hold the bare row. Production proved why: the six sectors are
-- owned by one workspace while 1755 of 1761 companies live in another, so a single copy under the
-- owner left every other workspace's children pointing at rows that do not exist. None of these
-- columns has a foreign key, so that would have committed silently. Each block below therefore
-- builds the workspace set from the owners *and* the referencing workspaces, and inserts one copy
-- per workspace in that set.
--
-- Order per family: insert the copies, repoint the children, then delete the bare row. A family
-- that another family depends on is handled first (countries before regions, sectors before
-- stages), because a copy carries qualified parent ids.
--
-- Idempotent by construction: every statement is guarded by the bare id, so once a workspace has
-- been rewritten nothing matches again. A workspace seeded after this change already carries
-- qualified ids and is never touched. The final check refuses to commit a run that left a dangling
-- reference, because the missing foreign keys would otherwise let it.

begin;

-- 1. Sectors. The workspace set includes every table that points at a sector, so a workspace that
--    owns companies but never owned `sec_hotels` still gets its own copy.
insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order, is_active, created_at, updated_at)
select w.workspace_id || '_' || s.id, w.workspace_id, s.code, s.name_ar, s.name_en, s.sort_order, s.is_active, s.created_at, s.updated_at
  from crm.sectors s
  join (
    select workspace_id from crm.sectors where id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    union select workspace_id from crm.pipeline_stages where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    union select workspace_id from crm.companies where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    union select workspace_id from crm.opportunities where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    union select workspace_id from crm.import_batches where default_sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    union select workspace_id from crm.ideas where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
  ) w on true
 where s.id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    on conflict (id) do nothing;

-- 2. Countries. Regions are in the set because a region copy carries a country id.
insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone, is_active, created_at, updated_at)
select w.workspace_id || '_' || c.id, w.workspace_id, c.code, c.name_ar, c.name_en, c.currency, c.calling_code, c.timezone, c.is_active, c.created_at, c.updated_at
  from crm.countries c
  join (
    select workspace_id from crm.countries where id ~ '^ctr_(eg|sa)$'
    union select workspace_id from crm.regions where country_id ~ '^ctr_(eg|sa)$'
    union select workspace_id from crm.companies where country_id ~ '^ctr_(eg|sa)$'
    union select workspace_id from crm.import_batches where default_country_id ~ '^ctr_(eg|sa)$'
    union select workspace_id from crm.competitor_market_presence where country_id ~ '^ctr_(eg|sa)$'
  ) w on true
 where c.id ~ '^ctr_(eg|sa)$'
    on conflict (id) do nothing;

-- 3. Regions. The copy carries the qualified country and parent, so it is correct the moment it
--    exists; the children are repointed before the bare rows go.
insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name, is_active, created_at, updated_at)
select w.workspace_id || '_' || r.id,
       w.workspace_id,
       case when r.country_id is null then null else w.workspace_id || '_' || r.country_id end,
       case when r.parent_id is null then null else w.workspace_id || '_' || r.parent_id end,
       r.level, r.name_ar, r.name_en, r.normalized_name, r.is_active, r.created_at, r.updated_at
  from crm.regions r
  join (
    select workspace_id from crm.regions where id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.companies where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.companies where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.companies where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.competitor_market_presence where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.competitor_market_presence where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.competitor_market_presence where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    union select workspace_id from crm.import_batches where default_region_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
  ) w on true
 where r.id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    on conflict (id) do nothing;

-- 4. Pipeline stages. Opportunities carry a stage id, so the set includes them.
insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, "position", outcome_type, created_at, updated_at)
select w.workspace_id || '_' || p.id, w.workspace_id,
       case when p.sector_id is null then null else w.workspace_id || '_' || p.sector_id end,
       p.code, p.name_ar, p.name_en, p."position", p.outcome_type, p.created_at, p.updated_at
  from crm.pipeline_stages p
  join (
    select workspace_id from crm.pipeline_stages where id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
    union select workspace_id from crm.opportunities where stage_id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
  ) w on true
 where p.id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
    on conflict (id) do nothing;

-- 5. Sources.
insert into crm.sources (id, workspace_id, code, name_ar, name_en, is_active, created_at, updated_at)
select w.workspace_id || '_' || s.id, w.workspace_id, s.code, s.name_ar, s.name_en, s.is_active, s.created_at, s.updated_at
  from crm.sources s
  join (
    select workspace_id from crm.sources where id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    union select workspace_id from crm.companies where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    union select workspace_id from crm.competitor_evidence_links where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    union select workspace_id from crm.market_needs where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    union select workspace_id from crm.market_pains where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
  ) w on true
 where s.id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    on conflict (id) do nothing;

-- 6. Tags.
insert into crm.tags (id, workspace_id, name_ar, name_en, normalized_name, created_at, updated_at)
select w.workspace_id || '_' || t.id, w.workspace_id, t.name_ar, t.name_en, t.normalized_name, t.created_at, t.updated_at
  from crm.tags t
  join (
    select workspace_id from crm.tags where id ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
    union select workspace_id from crm.companies where tag_ids && array['tag_no_website','tag_outdated_website','tag_online_booking','tag_ota_only','tag_chain','tag_independent','tag_hot_lead']
  ) w on true
 where t.id ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
    on conflict (id) do nothing;

-- 7. Repoint every child. Each statement qualifies with the row's own workspace, which now has a
--    copy of the parent, so the reference lands on a row that exists in that workspace.
update crm.pipeline_stages set sector_id = workspace_id || '_' || sector_id where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.companies set sector_id = workspace_id || '_' || sector_id where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.opportunities set sector_id = workspace_id || '_' || sector_id where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.import_batches set default_sector_id = workspace_id || '_' || default_sector_id where default_sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.ideas set sector_id = workspace_id || '_' || sector_id where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';

update crm.regions set country_id = workspace_id || '_' || country_id where country_id ~ '^ctr_(eg|sa)$';
update crm.companies set country_id = workspace_id || '_' || country_id where country_id ~ '^ctr_(eg|sa)$';
update crm.import_batches set default_country_id = workspace_id || '_' || default_country_id where default_country_id ~ '^ctr_(eg|sa)$';
update crm.competitor_market_presence set country_id = workspace_id || '_' || country_id where country_id ~ '^ctr_(eg|sa)$';

update crm.regions set parent_id = workspace_id || '_' || parent_id where parent_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set governorate_id = workspace_id || '_' || governorate_id where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set city_id = workspace_id || '_' || city_id where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set area_id = workspace_id || '_' || area_id where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set governorate_id = workspace_id || '_' || governorate_id where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set city_id = workspace_id || '_' || city_id where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set area_id = workspace_id || '_' || area_id where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.import_batches set default_region_id = workspace_id || '_' || default_region_id where default_region_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';

update crm.opportunities set stage_id = workspace_id || '_' || stage_id where stage_id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$';

update crm.companies set source_id = workspace_id || '_' || source_id where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.competitor_evidence_links set source_id = workspace_id || '_' || source_id where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_needs set source_id = workspace_id || '_' || source_id where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_pains set source_id = workspace_id || '_' || source_id where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';

update crm.companies c
   set tag_ids = coalesce((
         select array_agg(case when tag = any(seed.tag_ids) then c.workspace_id || '_' || tag else tag end order by ord)
           from unnest(c.tag_ids) with ordinality as u(tag, ord)
           cross join (select array[
             'tag_no_website','tag_outdated_website','tag_online_booking','tag_ota_only',
             'tag_chain','tag_independent','tag_hot_lead'
           ] as tag_ids) seed
       ), '{}'::text[])
 where c.tag_ids && array[
   'tag_no_website','tag_outdated_website','tag_online_booking','tag_ota_only',
   'tag_chain','tag_independent','tag_hot_lead'
 ];

-- 8. Delete the bare rows, now that nothing points at them.
delete from crm.sectors where id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
delete from crm.countries where id ~ '^ctr_(eg|sa)$';
delete from crm.regions where id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
delete from crm.pipeline_stages where id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$';
delete from crm.sources where id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
delete from crm.tags where id ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$';

-- 9. Refuse to commit a run that left a dangling reference. The three evidence links point at
--    crm.evidence_sources, not crm.sources: 0001 and 0037 both wire them that way, and checking them
--    against crm.sources raised on 224 rows that are perfectly valid. None of these columns has a foreign key,
--    so without this the migration would commit a workspace whose companies point at sectors that
--    were never created - which is exactly what the first version of this file did on production.
do $$
declare
  check_row record;
  dangling bigint;
  failures text := '';
begin
  for check_row in
    select * from (values
      ('companies', 'sector_id', 'sectors'),
      ('companies', 'country_id', 'countries'),
      ('companies', 'governorate_id', 'regions'),
      ('companies', 'city_id', 'regions'),
      ('companies', 'area_id', 'regions'),
      ('companies', 'source_id', 'sources'),
      ('opportunities', 'sector_id', 'sectors'),
      ('opportunities', 'stage_id', 'pipeline_stages'),
      ('pipeline_stages', 'sector_id', 'sectors'),
      ('regions', 'country_id', 'countries'),
      ('regions', 'parent_id', 'regions'),
      ('import_batches', 'default_sector_id', 'sectors'),
      ('import_batches', 'default_country_id', 'countries'),
      ('import_batches', 'default_region_id', 'regions'),
      ('ideas', 'sector_id', 'sectors'),
      ('competitor_market_presence', 'country_id', 'countries'),
      ('competitor_market_presence', 'governorate_id', 'regions'),
      ('competitor_market_presence', 'city_id', 'regions'),
      ('competitor_market_presence', 'area_id', 'regions'),
      ('competitor_evidence_links', 'source_id', 'evidence_sources'),
      ('market_needs', 'source_id', 'evidence_sources'),
      ('market_pains', 'source_id', 'evidence_sources')
    ) as t(child_table, child_column, parent_table)
  loop
    execute format($f$
      select count(*) from crm.%1$I c
       where c.%2$I is not null
         and not exists (
           select 1 from crm.%3$I p where p.workspace_id = c.workspace_id and p.id = c.%2$I
         )
    $f$, check_row.child_table, check_row.child_column, check_row.parent_table)
      into dangling;
    if dangling > 0 then
      failures := failures || format('%s.%s -> %s: %s rows; ', check_row.child_table, check_row.child_column, check_row.parent_table, dangling);
    end if;
  end loop;

  execute $f$
    select count(*) from crm.companies c
     where exists (
       select 1 from unnest(c.tag_ids) as tag
        where not exists (select 1 from crm.tags t where t.workspace_id = c.workspace_id and t.id = tag)
     )
  $f$ into dangling;
  if dangling > 0 then
    failures := failures || format('companies.tag_ids -> tags: %s rows; ', dangling);
  end if;

  if failures <> '' then
    raise exception 'tenant seed ids left dangling references after rewriting: %', failures;
  end if;
end $$;

commit;
