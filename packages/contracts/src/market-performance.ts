/** All-time opportunities by their recorded sector. Financial amounts are EGP piastres. */
export type MarketPerformanceRow = {
  sectorId: string;
  nameAr: string;
  nameEn: string;
  opportunities: number;
  won: number;
  lost: number;
  winRate: number | null;
  projects: number;
  attributedProjects: number;
  collectedPiasters: number;
  contributionPiasters: number;
  contractedProjects: number;
  contractValuePiasters: number;
  recurringTermProjects: number;
  monthlyRecurringPiasters: number;
};
