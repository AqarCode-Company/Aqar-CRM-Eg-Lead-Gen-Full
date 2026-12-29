export type ProjectCostEntry = {
  id: string; kind: 'cost' | 'reversal'; amountPiasters: number; reference: string;
  description: string; reversesId: string | null; recordedAt: string;
};

/** Cash contribution excludes tax, recurring charges and unrecorded costs. */
export type ProjectProfitability = {
  projectId: string; costPiasters: number; proposalId: string | null;
  netCollectedPiasters: number | null; commissionPiasters: number | null;
  contributionPiasters: number | null;
};

export type ProjectCostLedger = { entries: ProjectCostEntry[]; profitability: ProjectProfitability };
