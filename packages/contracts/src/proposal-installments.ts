export type InstallmentInput = { dueDate: string; amount: string };
export type ProposalInstallment = {
  position: number;
  dueDate: string;
  amountPiasters: number;
  allocatedPiasters: number;
  outstandingPiasters: number;
};

/** Apply the original proposal's net collections oldest due first. Refunds reopen the latest paid terms. */
export function allocateInstallments(
  terms: Array<{ position: number; dueDate: string; amountPiasters: number }>, netPiasters: number,
): ProposalInstallment[] {
  let remaining = Math.max(0, netPiasters);
  return terms.map((term) => {
    const allocatedPiasters = Math.min(remaining, term.amountPiasters);
    remaining -= allocatedPiasters;
    return { ...term, allocatedPiasters, outstandingPiasters: term.amountPiasters - allocatedPiasters };
  });
}
