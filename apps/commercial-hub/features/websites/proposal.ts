import { KIT } from './websitesData';
import type { PriceLine, Quote } from './pricing';

/**
 * The client-facing document, derived from the quote and the price list.
 *
 * Nothing here is a placeholder: the number, the issue date and the validity date are computed from the
 * quote that was actually built, so a proposal cannot go out carrying a made-up reference or a validity
 * date that disagrees with the quote it came from.
 *
 * The reference is derived, not issued: it names the quote it belongs to, so the same quote prints the
 * same reference instead of a new one every time the sheet re-renders. Its guarantee is deliberately
 * narrow and is what the code enforces:
 *
 *   inside one workspace, on one day, no two different quotes for two different clients share a
 *   reference, and the same quote always gets the same one.
 *
 * Two limits follow from that, and both are real rather than hidden:
 *  - It is workspace-scoped. A quote in another workspace hashes with that workspace's id, so the two
 *    never share a number; but the same client + quote in a workspace that passes no id cannot be told
 *    apart from the same quote in another one. `workspaceId` is therefore passed wherever the workspace
 *    is known, and the proposal sheet always passes it.
 *  - It identifies a quote configuration, not a database row. Two proposals for unnamed clients with
 *    identical terms on the same day are the same configuration and share a reference. A per-document
 *    number would need a persisted proposal row with a unique sequence; this module does not invent one.
 */
export interface ProposalDoc {
  /** Q-<yyyy><mm><dd>-<16 hex>: the same client key + quote terms on the same day print the same reference. */
  number: string;
  /** ISO date, YYYY-MM-DD, in the workspace timezone. */
  issuedOn: string;
  /** issuedOn plus the quote's own validity window, same timezone. */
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

/** YYYY-MM-DD in the given IANA timezone (default Africa/Cairo). Avoids UTC day-boundary shifts. */
function isoDateInZone(date: Date, timeZone: string = 'Africa/Cairo'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Add calendar days to a YYYY-MM-DD civil date without depending on the host timezone.
 * Uses UTC noon as an anchor so DST transitions cannot shift the calendar day.
 */
function addDaysToIsoDate(isoDate: string, days: number): string {
  const anchor = new Date(`${isoDate}T12:00:00.000Z`);
  anchor.setUTCDate(anchor.getUTCDate() + days);
  return anchor.toISOString().slice(0, 10);
}

/**
 * 64 bits of the signature, as 16 hex digits.
 *
 * Two FNV-1a lanes over the same text (the second walking it backwards from a different offset basis)
 * give 64 bits of state without depending on BigInt or a crypto API. Six hex digits gave 16.7 million
 * possible references, which is small enough that two different quote configurations could share one;
 * sixteen hex digits do not.
 */
const hash16 = (value: string): string => {
  const lane = (text: string, basis: number): number => {
    let hash = basis;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  };
  const forward = lane(value, 0x811c9dc5);
  const backward = lane([...value].reverse().join(''), 0x01000193);
  return `${forward.toString(16).padStart(8, '0')}${backward.toString(16).padStart(8, '0')}`.toUpperCase();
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
  /** Client identity (name or stable key). Required to prevent cross-client collisions. */
  clientKey: string;
  /** The workspace the quote belongs to; part of the reference, so two workspaces never share one. */
  workspaceId?: string;
  /** IANA timezone used for issuedOn / validUntil. Defaults to Africa/Cairo. */
  timeZone?: string;
}): ProposalDoc {
  const {
    quote,
    tierId,
    addonIds,
    extraPages,
    issuedOn,
    clientKey,
    workspaceId,
    timeZone = 'Africa/Cairo',
  } = input;

  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  const split: number[] = (tier?.payment_split as number[] | undefined) ?? [50, 50];
  const stages = STAGES[split.length] ?? STAGES[3] ?? ['contract', 'review', 'launch'];

  const issuedOnIso = isoDateInZone(issuedOn, timeZone);
  const day = issuedOnIso.replace(/-/g, '');
  const normalizedClient = clientKey.trim().toLowerCase() || 'unknown-client';

  // Signature includes client (and optional workspace) so identical quote shapes for different
  // clients never share a reference number. Lines are included so amount/unit changes are visible.
  const signature = [
    workspaceId ?? '',
    normalizedClient,
    tierId,
    [...addonIds].sort().join(','),
    String(extraPages),
    String(quote.total),
    quote.lines.map(({ id, amount, unit }) => `${id}:${amount}:${unit ?? ''}`).join(','),
    // The terms the document prints are part of its identity: two quotes that differ only in how long
    // they stay valid are two different proposals, so they cannot share a reference.
    String(quote.validityDays),
    quote.discount ? `${quote.discount.kind}:${quote.discount.value}:${quote.discount.amount}` : '',
  ].join('|');

  // Validity is a pure civil-date offset from issuedOn in the same timezone.
  const validUntilIso = addDaysToIsoDate(issuedOnIso, quote.validityDays);

  return {
    number: `Q-${day}-${hash16(signature)}`,
    issuedOn: issuedOnIso,
    validUntil: validUntilIso,
    paymentStages: split.map((percent, index) => ({ percent, stage: stages[index] ?? 'launch' })),
    vatApplies: Boolean(KIT.client_facing?.tax?.vat_line_applies),
    vatRatePercent: Number(KIT.client_facing?.tax?.rate_percent ?? 0),
  };
}
