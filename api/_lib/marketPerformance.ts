import type { Pool } from 'pg';
import type { MarketPerformanceRow } from '../../packages/contracts/src/market-performance.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { projectProfitabilities } from './projectProfitability.js';
import { marketClause, scopeClauses } from './scope.js';

type OpportunityRow = { sector_id: string; name_ar: string; name_en: string; status: string; project_id: string | null };
type Queryable = Pick<Pool, 'query'>;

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
  const sectors = new Map<string, MarketPerformanceRow>();
  for (const row of rows) {
    const sector = sectors.get(row.sector_id) ?? { sectorId: row.sector_id, nameAr: row.name_ar, nameEn: row.name_en,
      opportunities: 0, won: 0, lost: 0, winRate: null, projects: 0, attributedProjects: 0, collectedPiasters: 0, contributionPiasters: 0 };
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
