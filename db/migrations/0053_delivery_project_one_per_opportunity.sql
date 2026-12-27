-- One delivery project per won opportunity.
--
-- `createFromOpportunity` locks the opportunity row (`for update of o`) and refuses when a project
-- already points at it, so two handovers of the same deal cannot both win. `deliveryProjectLink`
-- takes no such lock and writes `opportunity_id` freely, so a handover racing a manual link - or two
-- manual links - could leave two projects on one won deal, and nothing in the schema stopped it.
-- This index is that stop, at the level where a race cannot get past it.
--
-- NULLs are distinct in a PostgreSQL unique index, so projects that carry no opportunity are
-- unaffected: only a second project pointing at the same opportunity is refused. The workspace is
-- part of the key, so the same opportunity id in another workspace is a different row.
--
-- Rows that already hold a duplicate cannot be indexed as they stand, so the block below resolves
-- them instead of leaving the apply to fail. For each (workspace_id, opportunity_id) held by more
-- than one project, the earliest project keeps the link (created_at, then id, decides) and the later
-- ones keep their own rows and lose only the opportunity link - the project, its milestones and its
-- documents stay - because a wrong link is cheaper to restore than a deleted project. The notice
-- says how many rows that touched. To see them before applying:
--
--   select workspace_id, opportunity_id, count(*), min(created_at)
--     from crm.delivery_projects where opportunity_id is not null
--    group by 1, 2 having count(*) > 1;
--
-- Rollback: 0053_delivery_project_one_per_opportunity.down.sql drops the index. The links this
-- migration cleared are not restored, because nothing records which project held them.

do $$
declare
  resolved integer;
begin
  with ranked as (
    select id,
           row_number() over (partition by workspace_id, opportunity_id order by created_at, id) as place
      from crm.delivery_projects
     where opportunity_id is not null
  )
  update crm.delivery_projects p
     set opportunity_id = null,
         updated_at = now()
    from ranked
   where p.id = ranked.id
     and ranked.place > 1;
  get diagnostics resolved = row_count;
  if resolved > 0 then
    raise notice '0053: cleared the duplicate opportunity link on % delivery project(s); the earliest project keeps it', resolved;
  end if;
end $$;

create unique index if not exists delivery_projects_ws_opportunity_uidx
  on crm.delivery_projects (workspace_id, opportunity_id);

-- The unique index answers the same lookups as 0046's delivery_projects_ws_opportunity_idx, and it is
-- kept rather than dropped here so the rollback is a single reversible statement.
