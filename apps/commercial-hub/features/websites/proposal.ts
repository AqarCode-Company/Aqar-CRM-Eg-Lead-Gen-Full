import { KIT } from './websitesData';
import type { PriceLine, Quote } from './pricing';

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

/**
 * A line's name in the document's own language.
 *
 * The quote carries the interface's Arabic label, which is right on screen and wrong in an English
 * proposal: the tier and add-on names exist in both languages in the price list, so the document picks the
 * one it is written in. A discount reason someone typed is left exactly as typed; only names follow the
 * language.
 */
export function lineLabel(line: PriceLine, lang: 'ar' | 'en'): string {
  const published = lang === 'ar' ? line.nameAr : line.nameEn;
  if (published) return published;
  if (line.kind === 'tier') {
    const tier = KIT.tiers.find((entry) => entry.id === line.id);
    const name = lang === 'ar' ? tier?.name_ar ?? tier?.name : tier?.name ?? tier?.name_ar;
    return name ?? line.label;
  }
  if (line.kind === 'addon') {
    const addon = KIT.addons.find((entry) => entry.id === line.id);
    const name = lang === 'ar' ? addon?.name_ar ?? addon?.name : addon?.name ?? addon?.name_ar;
    return name ?? line.label;
  }
  const count = Number((line.label.match(/\d+/) ?? ['0'])[0]);
  return lang === 'ar' ? `${count} صفحة زيادة` : `${count} extra page${count === 1 ? '' : 's'}`;
}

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
  const stages = STAGES[split.length] ?? STAGES[3] ?? ['contract', 'review', 'launch'];

  const day = isoDate(issuedOn).replace(/-/g, '');
  const signature = `${tierId}|${[...addonIds].sort().join(',')}|${extraPages}|${quote.total}|${quote.lines.map(({ id, amount, unit }) => `${id}:${amount}:${unit ?? ''}`).join(',')}`;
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
