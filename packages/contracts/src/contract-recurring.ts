export const RECURRING_CADENCES = ['monthly', 'yearly'] as const;
export type RecurringCadence = typeof RECURRING_CADENCES[number];
export type RecurringTerms = {
  version: number; cadence: RecurringCadence; amountPiasters: number; startsOn: string; endsOn: string | null;
  description: string; reference: string;
};
export type RecurringRevenue = { proposalId: string; clientName: string; terms: RecurringTerms; monthlyPiasters: number };
