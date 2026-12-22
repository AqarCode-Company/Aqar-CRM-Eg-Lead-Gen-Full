import { KIT } from './websitesData';
import type { PriceLine, Quote } from './pricing';

/**
 * The client-facing document, derived from the quote and the price list.
 *
 * Nothing here is a placeholder: the number, the issue date and the validity date are computed from the
 * quote that was actually built, so a proposal cannot go out carrying a made-up reference or a validity
 * date that disagrees with the quote it came from.
 *
 * A document number is issued, never derived. Nothing in this module can promise that a printed
 * reference identifies one client or one document: the client on a quote is a name someone typed, and a
 * name is not an identity, so any number computed here would be shared by two customers who happen to
 * be called the same thing. A proposal therefore has no number until it is issued and stored, which
 * gives it one from a persisted, workspace-scoped sequence. Until then the document is a draft and says
 * so; it prints no reference at all rather than one it cannot stand behind.
 *
 * What is still computed here is `configurationKey`: an internal label for the quote's configuration
 * (workspace, client key, tier, add-ons, pages, lines, validity, discount, day). It is stable for the
 * same configuration and different for different ones, which is useful for spotting a re-issue of the
 * same quote, and it is never printed on the document.
 */
export interface ProposalDoc {
  /**
   * The document's reference, once it has been issued and stored. `null` for a draft: a proposal that
   * has not been issued has no number, and this module will not compute one for it.
   */
  number: string | null;
  /** ISO date, YYYY-MM-DD, in the workspace timezone. */
  issuedOn: string;
  /** issuedOn plus the quote's own validity window, same timezone. */
  validUntil: string;
  /** Internal configuration key, available only when workspace and client identity are known. Never printed. */
  configurationKey: string | null;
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
  const normalizedClient = clientKey.trim().toLowerCase();
  const normalizedWorkspace = workspaceId?.trim() ?? '';

  // The internal key is useful only when both identities are known. A display name alone and an
  // anonymous draft cannot safely identify a workspace/client pair.
  const signature = [
    normalizedWorkspace,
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
    // A draft has no reference. The number is issued by the proposal store, not computed here.
    number: null,
    configurationKey: normalizedClient && normalizedWorkspace ? `${day}-${hash16(signature)}` : null,
    issuedOn: issuedOnIso,
    validUntil: validUntilIso,
    paymentStages: split.map((percent, index) => ({ percent, stage: stages[index] ?? 'launch' })),
    vatApplies: Boolean(KIT.client_facing?.tax?.vat_line_applies),
    vatRatePercent: Number(KIT.client_facing?.tax?.rate_percent ?? 0),
  };
}
