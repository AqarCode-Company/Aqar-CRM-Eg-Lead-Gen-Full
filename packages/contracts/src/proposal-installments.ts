export type InstallmentInput = { dueDate: string; amount: string };
export type InstallmentAllocation = { position: number; amountPiasters: number };
export type ProposalInstallment = {
  position: number;
  dueDate: string;
  amountPiasters: number;
  allocatedPiasters: number;
  outstandingPiasters: number;
};

/** Allocate a confirmed entry without exceeding a term's remaining or funded amount. */
export function allocateInstallmentEntry(terms: ProposalInstallment[], kind: 'collection' | 'refund', amount: number, position: number | null): InstallmentAllocation[] | null {
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  const ordered = position !== null ? terms.filter((term) => term.position === position) :
    kind === 'collection' ? terms : [...terms].reverse();
  let remaining = amount;
  const result: Array<{ position: number; amountPiasters: number }> = [];
  for (const term of ordered) {
    const part = Math.min(remaining, kind === 'collection' ? term.outstandingPiasters : term.allocatedPiasters);
    if (part > 0) result.push({ position: term.position, amountPiasters: part });
    remaining -= part;
    if (!remaining) return result;
  }
  return null;
}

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
