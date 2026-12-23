-- Reverse of 0039: put the shared constant ids back.
--
-- Read this before relying on it: once more than one workspace has been seeded, there is no SQL way
-- back. The previous schema held one row per constant id, so two workspaces cannot both be
-- represented; the guard below raises rather than merging them, and the honest rollback for that
-- state is the database snapshot, not this file. It exists for the window where a single workspace
-- is seeded, which is the only state the old schema could hold.
--
-- The base id is recovered by cutting the row's own workspace prefix, not by a regular expression:
-- `<workspace_id>_<base_id>` means the base id starts at `length(workspace_id) + 2`. A greedy
-- `regexp_replace(id, '^.*_', '')` turns `ws_sec_hotels` into `hotels` and `ws_sec_real_estate`
-- into `estate`, which is what the first version of this file did.
--
-- This can only work while at most one workspace holds a seed row per family: the previous schema
-- had `id` as the whole primary key, so two workspaces cannot both own `sec_hotels`. If more than
-- one workspace has been seeded, this migration raises instead of letting `on conflict do nothing`
-- pick the first workspace and quietly merge the others into it.

begin;

do $$
declare
  family text;
  base_regex text;
  holders bigint;
begin
  for family, base_regex in
    select * from (values
      ('sectors', '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'),
      ('countries', '^ctr_(eg|sa)$'),
      ('regions', '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'),
      ('pipeline_stages', '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'),
      ('sources', '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'),
      ('tags', '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$')
    ) as t(family, base_regex)
  loop
    execute format($f$
      select count(distinct workspace_id) from crm.%1$I
       where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
         and substr(id, length(workspace_id) + 2) ~ %2$L
    $f$, family, base_regex) into holders;
    if holders > 1 then
      raise exception 'cannot reverse 0039: % workspaces hold a qualified % seed row, and the previous schema can only store one', holders, family;
    end if;
  end loop;
end $$;

insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order, is_active, created_at, updated_at)
select substr(s.id, length(s.workspace_id) + 2), s.workspace_id, s.code, s.name_ar, s.name_en, s.sort_order, s.is_active, s.created_at, s.updated_at
  from crm.sectors s
 where substr(s.id, length(s.workspace_id) + 2) ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$'
   and s.id = s.workspace_id || '_' || substr(s.id, length(s.workspace_id) + 2)
    on conflict (id) do nothing;

insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone, is_active, created_at, updated_at)
select substr(c.id, length(c.workspace_id) + 2), c.workspace_id, c.code, c.name_ar, c.name_en, c.currency, c.calling_code, c.timezone, c.is_active, c.created_at, c.updated_at
  from crm.countries c
 where substr(c.id, length(c.workspace_id) + 2) ~ '^ctr_(eg|sa)$'
   and c.id = c.workspace_id || '_' || substr(c.id, length(c.workspace_id) + 2)
    on conflict (id) do nothing;

insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name, is_active, created_at, updated_at)
select substr(r.id, length(r.workspace_id) + 2),
       r.workspace_id,
       case when r.country_id is null then null else substr(r.country_id, length(r.workspace_id) + 2) end,
       case when r.parent_id is null then null else substr(r.parent_id, length(r.workspace_id) + 2) end,
       r.level, r.name_ar, r.name_en, r.normalized_name, r.is_active, r.created_at, r.updated_at
  from crm.regions r
 where substr(r.id, length(r.workspace_id) + 2) ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$'
   and r.id = r.workspace_id || '_' || substr(r.id, length(r.workspace_id) + 2)
    on conflict (id) do nothing;

insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, "position", outcome_type, created_at, updated_at)
select substr(p.id, length(p.workspace_id) + 2), p.workspace_id,
       case when p.sector_id is null then null else substr(p.sector_id, length(p.workspace_id) + 2) end,
       p.code, p.name_ar, p.name_en, p."position", p.outcome_type, p.created_at, p.updated_at
  from crm.pipeline_stages p
 where substr(p.id, length(p.workspace_id) + 2) ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$'
   and p.id = p.workspace_id || '_' || substr(p.id, length(p.workspace_id) + 2)
    on conflict (id) do nothing;

insert into crm.sources (id, workspace_id, code, name_ar, name_en, is_active, created_at, updated_at)
select substr(s.id, length(s.workspace_id) + 2), s.workspace_id, s.code, s.name_ar, s.name_en, s.is_active, s.created_at, s.updated_at
  from crm.sources s
 where substr(s.id, length(s.workspace_id) + 2) ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$'
   and s.id = s.workspace_id || '_' || substr(s.id, length(s.workspace_id) + 2)
    on conflict (id) do nothing;

insert into crm.tags (id, workspace_id, name_ar, name_en, normalized_name, created_at, updated_at)
select substr(t.id, length(t.workspace_id) + 2), t.workspace_id, t.name_ar, t.name_en, t.normalized_name, t.created_at, t.updated_at
  from crm.tags t
 where substr(t.id, length(t.workspace_id) + 2) ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$'
   and t.id = t.workspace_id || '_' || substr(t.id, length(t.workspace_id) + 2)
    on conflict (id) do nothing;

update crm.pipeline_stages set sector_id = substr(sector_id, length(workspace_id) + 2) where sector_id like workspace_id || '\_%';
update crm.companies set sector_id = substr(sector_id, length(workspace_id) + 2) where sector_id like workspace_id || '\_%';
update crm.opportunities set sector_id = substr(sector_id, length(workspace_id) + 2) where sector_id like workspace_id || '\_%';
update crm.opportunities set stage_id = substr(stage_id, length(workspace_id) + 2) where stage_id like workspace_id || '\_%';
update crm.import_batches set default_sector_id = substr(default_sector_id, length(workspace_id) + 2) where default_sector_id like workspace_id || '\_%';
update crm.ideas set sector_id = substr(sector_id, length(workspace_id) + 2) where sector_id like workspace_id || '\_%';

update crm.regions set country_id = substr(country_id, length(workspace_id) + 2) where country_id like workspace_id || '\_%';
update crm.companies set country_id = substr(country_id, length(workspace_id) + 2) where country_id like workspace_id || '\_%';
update crm.import_batches set default_country_id = substr(default_country_id, length(workspace_id) + 2) where default_country_id like workspace_id || '\_%';
update crm.competitor_market_presence set country_id = substr(country_id, length(workspace_id) + 2) where country_id like workspace_id || '\_%';

update crm.regions set parent_id = substr(parent_id, length(workspace_id) + 2) where parent_id like workspace_id || '\_%';
update crm.companies set governorate_id = substr(governorate_id, length(workspace_id) + 2) where governorate_id like workspace_id || '\_%';
update crm.companies set city_id = substr(city_id, length(workspace_id) + 2) where city_id like workspace_id || '\_%';
update crm.companies set area_id = substr(area_id, length(workspace_id) + 2) where area_id like workspace_id || '\_%';
update crm.competitor_market_presence set governorate_id = substr(governorate_id, length(workspace_id) + 2) where governorate_id like workspace_id || '\_%';
update crm.competitor_market_presence set city_id = substr(city_id, length(workspace_id) + 2) where city_id like workspace_id || '\_%';
update crm.competitor_market_presence set area_id = substr(area_id, length(workspace_id) + 2) where area_id like workspace_id || '\_%';
update crm.import_batches set default_region_id = substr(default_region_id, length(workspace_id) + 2) where default_region_id like workspace_id || '\_%';

update crm.companies set source_id = substr(source_id, length(workspace_id) + 2) where source_id like workspace_id || '\_%';
update crm.competitor_evidence_links set source_id = substr(source_id, length(workspace_id) + 2) where source_id like workspace_id || '\_%';
update crm.market_needs set source_id = substr(source_id, length(workspace_id) + 2) where source_id like workspace_id || '\_%';
update crm.market_pains set source_id = substr(source_id, length(workspace_id) + 2) where source_id like workspace_id || '\_%';

-- The array guard has to match the qualified ids the up migration wrote, not the bare ones.
update crm.companies c
   set tag_ids = coalesce((
         select array_agg(case when tag like c.workspace_id || '\_tag\_%' then substr(tag, length(c.workspace_id) + 2) else tag end order by ord)
           from unnest(c.tag_ids) with ordinality as u(tag, ord)
       ), '{}'::text[])
 where exists (
   select 1 from unnest(c.tag_ids) as tag where tag like c.workspace_id || '\_tag\_%'
 );

delete from crm.sectors where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^sec_(hotels|real_estate|travel|services|decoration|maintenance)$';
delete from crm.countries where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^ctr_(eg|sa)$';
delete from crm.regions where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^[a-z]{2}_(gov|city|area)_[a-z0-9_]+$';
delete from crm.pipeline_stages where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^stg_(hotels|real_estate|travel|services|decoration|maintenance)_(new|contacted|qualified|proposal_demo|negotiation|won|lost|deferred)$';
delete from crm.sources where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^src_(referral|booking|google_maps|facebook|instagram|walk_in|import|other)$';
delete from crm.tags where id = workspace_id || '_' || substr(id, length(workspace_id) + 2)
   and substr(id, length(workspace_id) + 2) ~ '^tag_(no_website|outdated_website|online_booking|ota_only|chain|independent|hot_lead)$';

commit;
