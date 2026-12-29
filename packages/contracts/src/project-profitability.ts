export type ProjectCostEntry = {
  id: string; kind: 'cost' | 'reversal'; amountPiasters: number; reference: string;
  description: string; reversesId: string | null; recordedAt: string;
};

/** Cash contribution includes recorded recurring collections and excludes tax and unrecorded costs.
 * Commission applies to the original proposal ledger only. */
export type ProjectProfitability = {
  projectId: string; costPiasters: number; proposalId: string | null;
  netCollectedPiasters: number | null; commissionPiasters: number | null;
  recurringCollectedPiasters: number | null;
  contributionPiasters: number | null;
};

export type ProjectCostLedger = { entries: ProjectCostEntry[]; profitability: ProjectProfitability };
