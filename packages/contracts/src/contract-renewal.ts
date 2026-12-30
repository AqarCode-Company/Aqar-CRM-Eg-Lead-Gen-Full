export type RenewalDate = { version: number; date: string; leadDays: number };
export type RenewalRecommendation = RenewalDate & {
  proposalId: string; proposalReference: string | null; clientName: string; daysRemaining: number;
};
