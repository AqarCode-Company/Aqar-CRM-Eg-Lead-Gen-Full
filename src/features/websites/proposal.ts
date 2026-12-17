import { KIT } from './websitesData';
import type { Quote } from './pricing';

/**
 * The client-facing document, derived from the quote and the price list.
 *
 * Nothing here is a placeholder: the number, the issue date and the validity date are computed from the
 * quote that was actually built, so a proposal cannot go out carrying a made-up reference or a validity
 * date that disagrees with the quote it came from.
 */
export interface ProposalDoc {
  /** Q-<yyyy><mm><dd>-<4 hex>, stable for the same quote on the same day. */
  number: string;
  /** ISO date, YYYY-MM-DD. */
  issuedOn: string;
  /** issuedOn plus the quote's own validity window. */
  validUntil: string;
  paymentStages: { percent: number; stage: PaymentStage }[];
  vatApplies: boolean;
  vatRatePercent: number;
}

export type PaymentStage = 'contract' | 'review' | 'launch' | 'delivery';

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/** FNV-1a, so the reference is derived from the quote rather than drawn at random. */
const hash4 = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
};

const STAGES: Record<number, PaymentStage[]> = {
  2: ['contract', 'delivery'],
  3: ['contract', 'review', 'launch'],
};

export function buildProposal(input: {
  quote: Quote;
  tierId: string;
  addonIds: string[];
  extraPages: number;
  issuedOn: Date;
}): ProposalDoc {
  const { quote, tierId, addonIds, extraPages, issuedOn } = input;
  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  const split: number[] = (tier?.payment_split as number[] | undefined) ?? [50, 50];
  const stages = STAGES[split.length] ?? STAGES[3];

  const day = isoDate(issuedOn).replace(/-/g, '');
  const signature = `${tierId}|${[...addonIds].sort().join(',')}|${extraPages}|${quote.total}`;
  const validUntil = new Date(issuedOn.getTime());
  validUntil.setUTCDate(validUntil.getUTCDate() + quote.validityDays);

  return {
    number: `Q-${day}-${hash4(signature)}`,
    issuedOn: isoDate(issuedOn),
    validUntil: isoDate(validUntil),
    paymentStages: split.map((percent, index) => ({ percent, stage: stages[index] ?? 'launch' })),
    vatApplies: Boolean(KIT.client_facing?.tax?.vat_line_applies),
    vatRatePercent: Number(KIT.client_facing?.tax?.rate_percent ?? 0),
  };
}
