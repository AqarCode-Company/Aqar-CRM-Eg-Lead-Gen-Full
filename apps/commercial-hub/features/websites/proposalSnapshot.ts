import type { Quote } from './pricing';
import { buildProposal, lineLabel, type PaymentStage } from './proposal';
import { KIT } from './websitesData';

/**
 * Everything the printed document needs, resolved once, so the sheet renders a value and never a
 * live one.
 *
 * The sheet used to resolve for itself: it read the kit for a tier's name and bullets and it built
 * the document from `new Date()`. That is correct for a draft, where the numbers are being edited.
 * It is wrong for an issued proposal, where the client already holds a document: a reprint that
 * re-resolves prints whatever the price list says today under the number that was issued yesterday.
 *
 * So the resolution moves out of the sheet. `snapshotFromQuote` builds a snapshot from the live
 * quote and the kit, which is the builder's job; `snapshotFromProposal` builds one from a stored
 * row and nothing else, which is the reprint's job. The sheet takes one snapshot and prints it.
 */
export type Lang = 'ar' | 'en';

/**
 * The tax line as the issued proposal holds it.
 *
 * A draft has no snapshot, so it prints what the price list says today. An issued proposal prints
 * what was stored when it was issued: a reprint after a registration is published, or after the rate
 * changes, must show the numbers the client was given, not the ones the kit carries now.
 */
export interface StoredVat {
  ratePercent: number | null;
  lineApplies: boolean;
  registrationNumber: string | null;
}

/** The tier facts a kit-only document falls back to, already worded for the document's language. */
export interface ScopeFacts {
  pages: string | null;
  timeline: string | null;
  revisions: string | null;
}

export interface ProposalSnapshot {
  /** The reference the database issued. Null for a draft, which prints no number at all. */
  number: string | null;
  /** ISO date, YYYY-MM-DD. */
  issuedOn: string;
  validUntil: string;
  /**
   * The payment split the document prints, or `null` when the source did not carry one.
   *
   * The issue does not store the split: it is `KIT.tiers[].payment_split`, read at render time. A
   * reprint therefore has nothing to print, and says so instead of reading the kit for a schedule
   * the client's document may not have carried. See the finding reported with this change.
   */
  paymentStages: { percent: number; stage: PaymentStage }[] | null;
  clientName: string;
  lang: Lang;
  /** The document's own lines, labels, notes and totals. */
  quote: Quote;
  /** The tier's printed name. */
  tierName: string;
  /** The tier's scope bullets, when its source carried them. */
  scopeItems: string[];
  /** The fallback facts, used only when there are no bullets to print. Null in a reprint. */
  scopeFacts: ScopeFacts;
  /**
   * True when the source this snapshot came from carried no scope at all. The sheet says so plainly
   * instead of reaching for a catalogue, because a silent fallback is the defect this exists to
   * remove.
   */
  scopeMissing: boolean;
  vat: StoredVat | null;
}

const NO_FACTS: ScopeFacts = { pages: null, timeline: null, revisions: null };

const copyFor = (lang: Lang) => ({
  pages: lang === 'ar' ? 'الصفحات' : 'Pages',
  timeline: lang === 'ar' ? 'المدة' : 'Timeline',
  revisions: lang === 'ar' ? 'جولات التعديل' : 'Revisions',
  days: lang === 'ar' ? 'يوم' : 'days',
  rounds: lang === 'ar' ? 'جولات' : 'rounds',
});

/**
 * The builder's snapshot: a draft being edited, so the live quote and the kit are the right sources.
 */
export function snapshotFromQuote(input: {
  quote: Quote;
  tierId: string;
  addonIds: string[];
  extraPages: number;
  clientName: string;
  lang: Lang;
  workspaceId?: string;
  /** The workspace's timezone: the issue and validity dates are civil dates in it. */
  timeZone: string;
  vat?: StoredVat | null;
}): ProposalSnapshot {
  const { quote, tierId, addonIds, extraPages, clientName, lang, workspaceId, timeZone } = input;
  const copy = copyFor(lang);
  const doc = buildProposal({
    quote,
    tierId,
    addonIds,
    extraPages,
    issuedOn: new Date(),
    clientKey: clientName,
    timeZone,
    ...(workspaceId ? { workspaceId } : {}),
  });
  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  const tierLine = quote.lines.find((line) => line.kind === 'tier');
  const items = (lang === 'ar' ? tierLine?.includesAr ?? tier?.includes_ar : tierLine?.includesEn ?? tier?.includes_en) ?? [];
  return {
    number: doc.number,
    issuedOn: doc.issuedOn,
    validUntil: doc.validUntil,
    paymentStages: doc.paymentStages,
    clientName,
    lang,
    quote,
    tierName: tierLine
      ? lineLabel(tierLine, lang)
      : lang === 'ar'
        ? tier?.name_ar ?? tier?.name ?? ''
        : tier?.name ?? tier?.name_ar ?? '',
    scopeItems: items,
    scopeFacts: items.length
      ? NO_FACTS
      : {
          pages: tier?.pages ? `${copy.pages}: ${tier.pages.min ?? 0}–${tier.pages.max ?? 0}` : null,
          timeline: tier?.timeline_days ? `${copy.timeline}: ${tier.timeline_days} ${copy.days}` : null,
          revisions: tier?.revisions ? `${copy.revisions}: ${tier.revisions} ${copy.rounds}` : null,
        },
    scopeMissing: false,
    vat: input.vat ?? null,
  };
}

/** The stored row, as the API returns it. Structural on purpose: no import cycle with the service. */
export interface StoredProposal {
  reference: string | null;
  clientName: string;
  language: Lang;
  quote: Quote;
  validityDays: number;
  issuedAt: string | null;
  vat: StoredVat | null;
}

/** ISO date in a zone, so a reprint does not shift a day across UTC midnight. */
function isoDateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Add calendar days to a YYYY-MM-DD civil date without depending on the host timezone. */
function addDays(iso: string, days: number): string {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, day, 12));
  anchor.setUTCDate(anchor.getUTCDate() + days);
  return anchor.toISOString().slice(0, 10);
}

/**
 * The reprint's snapshot: a stored row, and nothing else.
 *
 * Every figure here comes from the row. The quote is the jsonb the client saw, the reference and the
 * issue date are the columns the issue wrote, and the tax line is the 0043 snapshot. Nothing is
 * resolved from the kit or the price list, so the document cannot move under the client.
 *
 * The row stores the issue as an instant and not the zone it was issued in, so the caller passes the
 * workspace's zone to turn it into the civil date the draft showed.
 */
export function snapshotFromProposal(proposal: StoredProposal, timeZone: string): ProposalSnapshot {
  const lang = proposal.language;
  const issuedOn = proposal.issuedAt ? isoDateInZone(new Date(proposal.issuedAt), timeZone) : null;
  const tierLine = proposal.quote.lines.find((line) => line.kind === 'tier');
  const items = (lang === 'ar' ? tierLine?.includesAr : tierLine?.includesEn) ?? [];
  return {
    // An issued row carries a reference. A row without one has not been issued, and the sheet says
    // so rather than printing a number nobody gave it.
    number: proposal.reference,
    issuedOn: issuedOn ?? '',
    validUntil: issuedOn ? addDays(issuedOn, proposal.validityDays) : '',
    paymentStages: null,
    clientName: proposal.clientName,
    lang,
    quote: proposal.quote,
    tierName: tierLine ? lineLabel(tierLine, lang) : '',
    scopeItems: items,
    // No kit lookup on this path: an issued document prints the bullets it stored, or it says they
    // were not stored.
    scopeFacts: NO_FACTS,
    scopeMissing: items.length === 0,
    vat: proposal.vat,
  };
}
