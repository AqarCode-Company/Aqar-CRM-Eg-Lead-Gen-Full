-- Reverse of 0039: put the shared constant ids back.
--
-- This can only work while at most one workspace holds a seed row per family. The previous schema
-- had `id` as the whole primary key, so two workspaces cannot both own `sec_hotels`; if more than
-- one workspace has been seeded since the up migration, the insert below fails with a duplicate key
-- rather than silently picking a winner. That failure is the correct outcome: the state the down
-- migration restores cannot represent those rows.

begin;

insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order, is_active, created_at, updated_at)
select regexp_replace(s.id, '^.*_', ''), s.workspace_id, s.code, s.name_ar, s.name_en, s.sort_order, s.is_active, s.created_at, s.updated_at
  from crm.sectors s
 where s.id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
    on conflict (id) do nothing;

update crm.pipeline_stages set sector_id = regexp_replace(sector_id, '^.*_(sec_|ctr_)', '\1')
 where sector_id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.companies set sector_id = regexp_replace(sector_id, '^.*_(sec_)', '\1')
 where sector_id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.opportunities set sector_id = regexp_replace(sector_id, '^.*_(sec_)', '\1')
 where sector_id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.import_batches set default_sector_id = regexp_replace(default_sector_id, '^.*_(sec_)', '\1')
 where default_sector_id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
update crm.ideas set sector_id = regexp_replace(sector_id, '^.*_(sec_)', '\1')
 where sector_id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';

delete from crm.sectors
 where id ~ '^.+_sec_(hotels|real_estate|travel|services|decoration|maintenance)$';

insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone, is_active, created_at, updated_at)
select regexp_replace(c.id, '^.*_(ctr_)', '\1'), c.workspace_id, c.code, c.name_ar, c.name_en, c.currency, c.calling_code, c.timezone, c.is_active, c.created_at, c.updated_at
  from crm.countries c
 where c.id ~ '^.+_ctr_(eg|sa)$'
    on conflict (id) do nothing;

update crm.regions set country_id = regexp_replace(country_id, '^.*_(ctr_)', '\1')
 where country_id ~ '^.+_ctr_(eg|sa)$';
update crm.companies set country_id = regexp_replace(country_id, '^.*_(ctr_)', '\1')
 where country_id ~ '^.+_ctr_(eg|sa)$';
update crm.import_batches set default_country_id = regexp_replace(default_country_id, '^.*_(ctr_)', '\1')
 where default_country_id ~ '^.+_ctr_(eg|sa)$';
update crm.competitor_market_presence set country_id = regexp_replace(country_id, '^.*_(ctr_)', '\1')
 where country_id ~ '^.+_ctr_(eg|sa)$';

delete from crm.countries
 where id ~ '^.+_ctr_(eg|sa)$';

insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name, is_active, created_at, updated_at)
select regexp_replace(r.id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1'),
       r.workspace_id, r.country_id,
       case when r.parent_id is null then null else regexp_replace(r.parent_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1') end,
       r.level, r.name_ar, r.name_en, r.normalized_name, r.is_active, r.created_at, r.updated_at
  from crm.regions r
 where r.id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
    on conflict (id) do nothing;

update crm.regions set parent_id = regexp_replace(parent_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where parent_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set governorate_id = regexp_replace(governorate_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where governorate_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set city_id = regexp_replace(city_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where city_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.companies set area_id = regexp_replace(area_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where area_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set governorate_id = regexp_replace(governorate_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where governorate_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set city_id = regexp_replace(city_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where city_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
update crm.competitor_market_presence set area_id = regexp_replace(area_id, '^.*_([a-z]{2}_(gov|city|area)_)', '\1')
 where area_id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';

delete from crm.regions
 where id ~ '^.+_[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';

insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, "position", outcome_type, created_at, updated_at)
select regexp_replace(p.id, '^.*_(stg_)', '\1'), p.workspace_id, p.sector_id, p.code, p.name_ar, p.name_en, p."position", p.outcome_type, p.created_at, p.updated_at
  from crm.pipeline_stages p
 where p.id ~ '^.+_stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
    on conflict (id) do nothing;

delete from crm.pipeline_stages
 where id ~ '^.+_stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$';

insert into crm.sources (id, workspace_id, code, name_ar, name_en, is_active, created_at, updated_at)
select regexp_replace(s.id, '^.*_(src_)', '\1'), s.workspace_id, s.code, s.name_ar, s.name_en, s.is_active, s.created_at, s.updated_at
  from crm.sources s
 where s.id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
    on conflict (id) do nothing;

update crm.companies set source_id = regexp_replace(source_id, '^.*_(src_)', '\1')
 where source_id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.competitor_evidence_links set source_id = regexp_replace(source_id, '^.*_(src_)', '\1')
 where source_id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_needs set source_id = regexp_replace(source_id, '^.*_(src_)', '\1')
 where source_id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
update crm.market_pains set source_id = regexp_replace(source_id, '^.*_(src_)', '\1')
 where source_id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';

delete from crm.sources
 where id ~ '^.+_src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';

insert into crm.tags (id, workspace_id, name_ar, name_en, normalized_name, created_at, updated_at)
select regexp_replace(t.id, '^.*_(tag_)', '\1'), t.workspace_id, t.name_ar, t.name_en, t.normalized_name, t.created_at, t.updated_at
  from crm.tags t
 where t.id ~ '^.+_tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
    on conflict (id) do nothing;

update crm.companies c
   set tag_ids = coalesce((
         select array_agg(regexp_replace(tag, '^.*_(tag_)', '\1') order by ord)
           from unnest(c.tag_ids) with ordinality as u(tag, ord)
          where tag ~ '^.+_tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
       ), '{}'::text[])
 where c.tag_ids && array[
   'tag_no_website','tag_outdated_website','tag_online_booking','tag_ota_only',
   'tag_chain','tag_independent','tag_hot_lead'
 ];

delete from crm.tags
 where id ~ '^.+_tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$';

commit;
