import type { Pool } from 'pg';
import type { MarketPerformanceRow } from '../../packages/contracts/src/market-performance.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { projectProfitabilities } from './projectProfitability.js';
import { marketClause, scopeClauses } from './scope.js';

type OpportunityRow = { sector_id: string; name_ar: string; name_en: string; status: string; project_id: string | null };
type Queryable = Pick<Pool, 'query'>;

type ContractMetrics = { proposal_id: string; value: string; monthly: string | null };

/** Current agreed contract versions and recurring terms, using the workspace calendar. */
async function contractMetrics(db: Queryable, workspace: string, proposals: string[]): Promise<Map<string, ContractMetrics>> {
  if (!proposals.length) return new Map();
  const { rows } = await db.query<ContractMetrics>(`
    with today as (
      select (now() at time zone coalesce((select name from pg_timezone_names where name = w.timezone), 'UTC'))::date as date
        from crm.workspaces w where w.id = $1
    )
    select c.proposal_id, v.amount_piasters::text as value,
      case when t.contract_id is null then null
        else round(t.amount_piasters::numeric / case when t.cadence = 'yearly' then 12 else 1 end)::text end as monthly
      from crm.commercial_contracts c
      join crm.commercial_contract_versions v on v.workspace_id = c.workspace_id and v.contract_id = c.id and v.version = c.current_version
      cross join today
      left join crm.contract_recurring_terms t on t.workspace_id = c.workspace_id and t.contract_id = c.id
        and t.version = c.current_version and t.starts_on <= today.date and (t.ends_on is null or t.ends_on > today.date)
     where c.workspace_id = $1 and c.status = 'active' and c.proposal_id = any($2::text[])`, [workspace, proposals]);
  return new Map(rows.map(row => [row.proposal_id, row]));
}

/** One opportunity belongs to one recorded sector. Project contribution uses the delivery ledger definition. */
export async function marketPerformance(db: Queryable, workspace: string, scope: { market?: unknown; place?: unknown }): Promise<MarketPerformanceRow[]> {
  const params: unknown[] = [workspace];
  const add = (value: unknown) => '$' + params.push(value);
  const clauses = [...marketClause(scope.market, 'o', add), ...scopeClauses({ place: scope.place }, 'c', add)];
  const { rows } = await db.query<OpportunityRow>(
    `select o.sector_id, s.name_ar, s.name_en, o.status, p.id as project_id
       from crm.opportunities o
       join crm.sectors s on s.workspace_id = o.workspace_id and s.id = o.sector_id
       left join crm.companies c on c.workspace_id = o.workspace_id and c.id = o.company_id
       left join crm.delivery_projects p on p.workspace_id = o.workspace_id and p.opportunity_id = o.id
      where o.workspace_id = $1 and not o.is_deleted ${clauses.map(c => `and ${c}`).join(' ')}`,
    params,
  );
  const projects = await projectProfitabilities(db, workspace, rows.flatMap(row => row.project_id ? [row.project_id] : []));
  const byProject = new Map(projects.map(project => [project.projectId, project]));
  const contracts = await contractMetrics(db, workspace, projects.flatMap(project => project.proposalId ? [project.proposalId] : []));
  const sectors = new Map<string, MarketPerformanceRow>();
  for (const row of rows) {
    const sector = sectors.get(row.sector_id) ?? { sectorId: row.sector_id, nameAr: row.name_ar, nameEn: row.name_en,
      opportunities: 0, won: 0, lost: 0, winRate: null, projects: 0, attributedProjects: 0, collectedPiasters: 0, contributionPiasters: 0,
      contractedProjects: 0, contractValuePiasters: 0, recurringTermProjects: 0, monthlyRecurringPiasters: 0 };
    sector.opportunities++;
    if (row.status === 'won') sector.won++;
    if (row.status === 'lost') sector.lost++;
    if (row.project_id) {
      sector.projects++;
      const report = byProject.get(row.project_id);
      if (report?.contributionPiasters != null) {
        sector.attributedProjects++;
        sector.collectedPiasters += (report.netCollectedPiasters ?? 0) + (report.recurringCollectedPiasters ?? 0);
        sector.contributionPiasters += report.contributionPiasters;
        const contract = report.proposalId ? contracts.get(report.proposalId) : undefined;
        if (contract) {
          sector.contractedProjects++;
          sector.contractValuePiasters += Number(contract.value);
          if (contract.monthly !== null) {
            sector.recurringTermProjects++;
            sector.monthlyRecurringPiasters += Number(contract.monthly);
          }
        }
      }
    }
    sectors.set(row.sector_id, sector);
  }
  return [...sectors.values()].map(sector => ({ ...sector,
    winRate: sector.won + sector.lost ? sector.won / (sector.won + sector.lost) : null,
  })).sort((a, b) => b.opportunities - a.opportunities || a.nameEn.localeCompare(b.nameEn));
}

export async function marketPerformanceReport(user: AuthUser, scope: { market?: unknown; place?: unknown }): Promise<DbApiResult> {
  return { status: 200, body: { sectors: await marketPerformance(getDbPool(), user.uid, scope) } };
}
