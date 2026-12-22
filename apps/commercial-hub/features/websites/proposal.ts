import { KIT } from './websitesData';
import type { PriceLine, Quote } from './pricing';

/**
 * The client-facing document, derived from the quote and the price list.
 *
 * Nothing here is a placeholder: the number, the issue date and the validity date are computed from the
 * quote that was actually built, so a proposal cannot go out carrying a made-up reference or a validity
 * date that disagrees with the quote it came from.
 *
 * The reference includes a normalized client key (and optional workspace id) so two different clients
 * with an identical quote configuration on the same day never share a number.
 */
export interface ProposalDoc {
  /** Q-<yyyy><mm><dd>-<6 hex>, stable for the same client + quote on the same day. */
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

/** FNV-1a truncated to 6 hex digits. Deterministic, fast, sufficient for a human-readable reference. */
const hash6 = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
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
  /** Optional workspace scope for stronger isolation. */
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
  ].join('|');

  // Validity is a pure civil-date offset from issuedOn in the same timezone.
  const validUntilIso = addDaysToIsoDate(issuedOnIso, quote.validityDays);

  return {
    number: `Q-${day}-${hash6(signature)}`,
    issuedOn: issuedOnIso,
    validUntil: validUntilIso,
    paymentStages: split.map((percent, index) => ({ percent, stage: stages[index] ?? 'launch' })),
    vatApplies: Boolean(KIT.client_facing?.tax?.vat_line_applies),
    vatRatePercent: Number(KIT.client_facing?.tax?.rate_percent ?? 0),
  };
}
