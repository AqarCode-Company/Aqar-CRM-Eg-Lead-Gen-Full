-- Seed rows carried shared constant ids: every workspace that seeded itself wrote `sec_hotels`,
-- `ctr_eg`, `eg_gov_cairo`, `stg_hotels_new`, `src_import` and `tag_chain`. `crm.*` primary keys are
-- `id` alone, so the first workspace to seed owned those ids and `api/_lib/db.ts` refused the next
-- workspace's insert with WORKSPACE_CONFLICT: the bootstrap failed and the user was left on the
-- error screen. New workspaces now seed `<workspace_id>_<seed_id>` (see `seedDocumentId` in
-- `apps/growth-operations/features/crm/seedService.ts`). This migration rewrites the workspaces
-- that were seeded before that change, and every column that points at a seed row.
--
-- Order per family: insert the qualified copy, repoint the children, then delete the bare row. The
-- foreign keys are neither deferrable nor ON UPDATE CASCADE, so a child must never point at a
-- missing parent, and an in-place id update would violate `ideas (workspace_id, sector_id)`.
--
-- Idempotent by construction: every statement is guarded by the bare id, so once a workspace has
-- been rewritten there is nothing left to match. A workspace seeded after this change already
-- carries qualified ids and is never touched.

begin;

-- 1. Sectors.
insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order, is_active, created_at, updated_at)
select s.workspace_id || '_' || s.id, s.workspace_id, s.code, s.name_ar, s.name_en, s.sort_order, s.is_active, s.created_at, s.updated_at
  from crm.sectors s
 where s.id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    on conflict (id) do nothing;

update crm.pipeline_stages set sector_id = workspace_id || '_' || sector_id
 where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.companies set sector_id = workspace_id || '_' || sector_id
 where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.opportunities set sector_id = workspace_id || '_' || sector_id
 where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.import_batches set default_sector_id = workspace_id || '_' || default_sector_id
 where default_sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.ideas set sector_id = workspace_id || '_' || sector_id
 where sector_id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';

delete from crm.sectors
 where id ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';

-- 2. Countries.
insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone, is_active, created_at, updated_at)
select c.workspace_id || '_' || c.id, c.workspace_id, c.code, c.name_ar, c.name_en, c.currency, c.calling_code, c.timezone, c.is_active, c.created_at, c.updated_at
  from crm.countries c
 where c.id ~ '^ctr_(eg|sa)$'
    on conflict (id) do nothing;

update crm.regions set country_id = workspace_id || '_' || country_id
 where country_id ~ '^ctr_(eg|sa)$';
update crm.companies set country_id = workspace_id || '_' || country_id
 where country_id ~ '^ctr_(eg|sa)$';
update crm.import_batches set default_country_id = workspace_id || '_' || default_country_id
 where default_country_id ~ '^ctr_(eg|sa)$';
update crm.competitor_market_presence set country_id = workspace_id || '_' || country_id
 where country_id ~ '^ctr_(eg|sa)$';

delete from crm.countries
 where id ~ '^ctr_(eg|sa)$';

-- 3. Regions. The copy carries the qualified country and parent, so the row is correct the moment
-- it exists; the children are repointed before the bare rows go.
insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name, is_active, created_at, updated_at)
select r.workspace_id || '_' || r.id,
       r.workspace_id,
       r.country_id,
       case when r.parent_id is null then null else r.workspace_id || '_' || r.parent_id end,
       r.level, r.name_ar, r.name_en, r.normalized_name, r.is_active, r.created_at, r.updated_at
  from crm.regions r
 where r.id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    on conflict (id) do nothing;

update crm.regions set parent_id = workspace_id || '_' || parent_id
 where parent_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set governorate_id = workspace_id || '_' || governorate_id
 where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set city_id = workspace_id || '_' || city_id
 where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set area_id = workspace_id || '_' || area_id
 where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set governorate_id = workspace_id || '_' || governorate_id
 where governorate_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set city_id = workspace_id || '_' || city_id
 where city_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set area_id = workspace_id || '_' || area_id
 where area_id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';

delete from crm.regions
 where id ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';

-- 4. Pipeline stages.
insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, "position", outcome_type, created_at, updated_at)
select p.workspace_id || '_' || p.id, p.workspace_id, p.sector_id, p.code, p.name_ar, p.name_en, p."position", p.outcome_type, p.created_at, p.updated_at
  from crm.pipeline_stages p
 where p.id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
    on conflict (id) do nothing;

delete from crm.pipeline_stages
 where id ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$';

-- 5. Sources.
insert into crm.sources (id, workspace_id, code, name_ar, name_en, is_active, created_at, updated_at)
select s.workspace_id || '_' || s.id, s.workspace_id, s.code, s.name_ar, s.name_en, s.is_active, s.created_at, s.updated_at
  from crm.sources s
 where s.id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    on conflict (id) do nothing;

update crm.companies set source_id = workspace_id || '_' || source_id
 where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.competitor_evidence_links set source_id = workspace_id || '_' || source_id
 where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_needs set source_id = workspace_id || '_' || source_id
 where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_pains set source_id = workspace_id || '_' || source_id
 where source_id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';

delete from crm.sources
 where id ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';

-- 6. Tags. `companies.tag_ids` is an array, so the ids are rewritten element by element.
insert into crm.tags (id, workspace_id, name_ar, name_en, normalized_name, created_at, updated_at)
select t.workspace_id || '_' || t.id, t.workspace_id, t.name_ar, t.name_en, t.normalized_name, t.created_at, t.updated_at
  from crm.tags t
 where t.id ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
    on conflict (id) do nothing;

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

delete from crm.tags
 where id ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$';

commit;
