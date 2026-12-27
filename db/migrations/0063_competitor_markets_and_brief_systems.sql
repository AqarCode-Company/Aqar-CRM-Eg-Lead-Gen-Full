-- Which markets a competitor works in, and which market system a solution brief builds.
--
-- A competitor is narrowed by place only: it has no market, so the competitor screens cannot follow
-- the market chosen in the header, and a clinic software house shows up beside hotel booking engines.
-- A solution brief names no system either, so the system a market runs on and the brief that builds it
-- are not linked, and nothing says which systems we have a plan for.
--
--   * `crm.competitor_markets` is one row per competitor and market (a sector of any level: a market
--     filed at a niche covers every type under it, as the header reads it).
--   * `crm.solution_briefs.system_id` is the market system the brief builds, or null.
--
-- Every relation is through (workspace_id, id), so no row can point at another workspace's.
--
-- Additive: one new empty table, and one nullable column on a table that holds tens of rows.
-- Rollback: 0063_competitor_markets_and_brief_systems.down.sql.

create table if not exists crm.competitor_markets (
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  competitor_id text not null,
  sector_id     text not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, competitor_id, sector_id),
  constraint competitor_markets_workspace_competitor_fk
    foreign key (workspace_id, competitor_id) references crm.competitors (workspace_id, id) on delete cascade,
  constraint competitor_markets_workspace_sector_fk
    foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id) on delete cascade
);

-- The header reads a market and asks which competitors are in it.
create index if not exists competitor_markets_ws_sector_idx
  on crm.competitor_markets (workspace_id, sector_id);

alter table crm.solution_briefs add column if not exists system_id text;

alter table crm.solution_briefs drop constraint if exists solution_briefs_workspace_system_fk;
alter table crm.solution_briefs add constraint solution_briefs_workspace_system_fk
  foreign key (workspace_id, system_id) references crm.market_systems (workspace_id, id) on delete set null (system_id) not valid;
alter table crm.solution_briefs validate constraint solution_briefs_workspace_system_fk;

create index if not exists solution_briefs_ws_system_idx
  on crm.solution_briefs (workspace_id, system_id) where system_id is not null;
