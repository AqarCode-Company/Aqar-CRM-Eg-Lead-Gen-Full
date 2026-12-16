import type { Opportunity, Region, Sector } from '../../types/crm';

/**
 * Swimlane grouping for the pipeline board.
 *
 * Two groupings ship today: sector, and priority. Both are *derived* from data the
 * opportunity already carries, so a lane never invents a value and a drag never
 * writes a grouping field that the schema does not have.
 *
 * - Sector comes from `opportunity.sectorId` (set from the company, which owns it).
 * - Priority is a deal-weight band computed from estimated value x probability,
 *   which is the closest thing the model has to a priority: the board sorts work by
 *   how much money a deal is worth once weighted by how likely it is.
 */

export type BoardGrouping = 'none' | 'sector' | 'priority' | 'governorate';

export const BOARD_GROUPINGS: BoardGrouping[] = ['none', 'sector', 'priority', 'governorate'];

/**
 * Priority band edges, in the workspace's default currency (EGP). Weighted value is
 * `estimatedValue * probability / 100`, so a 1,000,000 deal at 20% weighs 200,000.
 * Change these two numbers to re-cut the bands for another market.
 */
export const PRIORITY_BAND_EDGES = { high: 500_000, medium: 150_000 } as const;

export type PriorityBand = 'high' | 'medium' | 'low' | 'unscored';

export function weightedValue(opp: Opportunity): number | null {
  if (opp.estimatedValue === null) return null;
  return opp.estimatedValue * ((opp.probability ?? 0) / 100);
}

export function priorityBand(opp: Opportunity): PriorityBand {
  const weighted = weightedValue(opp);
  if (weighted === null) return 'unscored';
  if (weighted >= PRIORITY_BAND_EDGES.high) return 'high';
  if (weighted >= PRIORITY_BAND_EDGES.medium) return 'medium';
  return 'low';
}

export interface BoardLane {
  key: string;
  label: string;
  hint: string | null;
  matches: (opp: Opportunity) => boolean;
}

export function isBoardGrouping(value: string | null | undefined): value is Exclude<BoardGrouping, 'none'> {
  return value === 'sector' || value === 'priority' || value === 'governorate';
}

export function parseBoardGrouping(value: string | null | undefined): BoardGrouping {
  return isBoardGrouping(value) ? value : 'none';
}

/**
 * Builds every lane for the chosen grouping from reference data, not from the rows
 * on screen. That is what keeps an empty lane visible instead of vanishing when its
 * last card moves out.
 */
export interface BoardLaneContext {
  /** Governorate-level regions, used by the governorate grouping. */
  governorates?: Region[];
  /** Company id -> its governorate region id. Opportunities carry no governorate of their own. */
  companyGovernorate?: Map<string, string | null>;
}

export function buildBoardLanes(
  grouping: BoardGrouping,
  sectors: Sector[],
  locale: 'ar' | 'en',
  t: (path: string) => string,
  context: BoardLaneContext = {},
): BoardLane[] {
  if (grouping === 'sector') {
    const ordered = [...sectors].sort((a, b) => a.sortOrder - b.sortOrder);
    return ordered.map((sector) => ({
      key: `sector:${sector.id}`,
      label: locale === 'ar' ? sector.nameAr : sector.nameEn,
      hint: null,
      matches: (opp: Opportunity) => opp.sectorId === sector.id,
    }));
  }

  if (grouping === 'priority') {
    const bands: Array<{ band: PriorityBand; hint: string }> = [
      {
        band: 'high',
        hint: t('opportunities.priorityHints.high').replace(
          '{amount}',
          String(PRIORITY_BAND_EDGES.high / 1000),
        ),
      },
      {
        band: 'medium',
        hint: t('opportunities.priorityHints.medium')
          .replace('{min}', String(PRIORITY_BAND_EDGES.medium / 1000))
          .replace('{max}', String(PRIORITY_BAND_EDGES.high / 1000)),
      },
      {
        band: 'low',
        hint: t('opportunities.priorityHints.low').replace(
          '{amount}',
          String(PRIORITY_BAND_EDGES.medium / 1000),
        ),
      },
      { band: 'unscored', hint: t('opportunities.priorityHints.unscored') },
    ];
    return bands.map(({ band, hint }) => ({
      key: `priority:${band}`,
      label: t(`opportunities.priorityBands.${band}`),
      hint,
      matches: (opp: Opportunity) => priorityBand(opp) === band,
    }));
  }

  if (grouping === 'governorate') {
    const governorates = [...(context.governorates ?? [])].sort((a, b) =>
      (locale === 'ar' ? a.nameAr : a.nameEn).localeCompare(locale === 'ar' ? b.nameAr : b.nameEn, 'ar'),
    );
    const known = new Set(governorates.map((g) => g.id));
    const companyGovernorate = context.companyGovernorate;
    const lanes: BoardLane[] = governorates.map((gov) => ({
      key: `governorate:${gov.id}`,
      label: locale === 'ar' ? gov.nameAr : gov.nameEn,
      hint: null,
      matches: (opp: Opportunity) => (companyGovernorate?.get(opp.companyId) ?? null) === gov.id,
    }));
    // Every company whose governorate is missing or unknown still needs a home, so
    // the board never hides a card just because reference data has no lane for it.
    lanes.push({
      key: 'governorate:__unspecified__',
      label: t('opportunities.groupUnspecified'),
      hint: null,
      matches: (opp: Opportunity) => {
        const gov = companyGovernorate?.get(opp.companyId) ?? null;
        return gov === null || !known.has(gov);
      },
    });
    return lanes;
  }

  return [
    {
      key: 'all',
      label: '',
      hint: null,
      matches: () => true,
    },
  ];
}

/** The lane a card actually belongs to, used to tell a cross-lane drop from a stage move. */
export function laneKeyForOpportunity(lanes: BoardLane[], opp: Opportunity): string | null {
  const lane = lanes.find((candidate) => candidate.matches(opp));
  return lane ? lane.key : null;
}
