/**
 * The quote rules, pure and database-free.
 *
 * They live in their own module for one reason: every guard here is a refusal that must be provable
 * without a database. The save calls this and returns its verdict; the unit suite calls the same
 * function, so the guards have tests that run everywhere instead of only where a Postgres is wired up.
 *
 * What is priced by the price list, and what is not:
 *   - `tier`  - exactly one line, and its amount must be the published price for the chosen tier.
 *   - `addon` - each one must be on the published list, and its amount must be the published price
 *               (an add-on the list prices as "quoted separately" has no number to check).
 *   - `pages` - extra pages. The price list publishes a per-page figure in the delivery kit, not in
 *               `crm.website_pricing_*`, so this line is operator-priced on purpose: it is checked for
 *               being non-negative, and nothing more.
 *   - any other kind - operator-priced on purpose, same rule as `pages`.
 *
 * A second `tier` line is refused: two tier lines would let a caller price a proposal from two tiers
 * and still pass the "one of them matches" check.
 */

/** The one currency this product sells in. A quote in another one has no price list behind it. */

export const QUOTE_CURRENCY = 'EGP';

/** The units that bill repeatedly; a line in one of them is not part of the one-time subtotal. */
const RECURRING_UNITS = new Set(['per_month', 'per_year', 'per_hour']);

/** numeric(12,2): the largest amount crm.commercial_proposals can store. */
const MONEY_COLUMN_MAX = 9_999_999_999.99;

export type QuoteLine = { id: string; label: string; amount: number; kind: string; unit?: string };
export type QuoteSnapshot = {
  currency: string;
  lines: QuoteLine[];
  subtotal: number;
  discount: { amount: number; kind: 'percent' | 'amount'; value: number; reason: string; actor: string } | null;
  total: number;
  monthlyTotal?: number;
  yearlyTotal?: number;
  validityDays: number;
  notes: string[];
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const isMoney = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export type QuoteErrorCode = 'bad_quote' | 'price_changed' | 'lines_do_not_add_up' | 'unsupported_currency' | 'discount_below_floor';

export type QuoteCheck =
  | { ok: true; quote: QuoteSnapshot }
  | { ok: false; code: QuoteErrorCode; error: string };

/**
 * The quote, checked against itself and against the published price list.
 *
 * Pure, so the same rule is testable without a database. `tierPrice` and `addonPrices` are what the
 * catalogue publishes now; a line whose amount disagrees with them means the tab priced from an older
 * list, and saving it would issue a proposal for a price the product no longer charges.
 */

export function checkQuote(
  input: unknown,
  published: { tierPrice: number; addonPrices: Map<string, number | null>; tierFloor?: number | null },
): QuoteCheck {
  const raw = asRecord(input);
  const lines = Array.isArray(raw.lines) ? raw.lines.map(asRecord) : null;
  if (!lines || lines.length === 0) return { ok: false, code: 'bad_quote', error: 'A quote needs at least one line.' };
  const normalized: QuoteLine[] = [];
  const seenAddons = new Set<string>();
  for (const line of lines) {
    const id = text(line.id, 120);
    const label = text(line.label, 300);
    const amount = Number(line.amount);
    const kind = text(line.kind, 20);
    if (!id || !label || !isMoney(amount) || !kind) {
      return { ok: false, code: 'bad_quote', error: 'Every line needs an id, a label and a non-negative amount.' };
    }
    // A line the money column cannot hold, or one carrying more precision than a piastre, is refused
    // rather than rounded: rounding a price the client sent is how 100.005 becomes 100.01 silently.
    if (amount > MONEY_COLUMN_MAX) {
      return { ok: false, code: 'bad_quote', error: 'A line amount is larger than the money column can hold.' };
    }
    if (Math.round(amount * 100) !== amount * 100) {
      return { ok: false, code: 'bad_quote', error: 'A line amount carries more than two decimals.' };
    }
    const lineCurrency = text(line.currency, 8);
    if (lineCurrency && lineCurrency !== QUOTE_CURRENCY) {
      return { ok: false, code: 'unsupported_currency', error: `A line is priced in ${lineCurrency}; proposals are priced in ${QUOTE_CURRENCY}.` };
    }
    if (kind === 'addon') {
      const addonKey = id.startsWith('addon:') ? id : `addon:${id}`;
      if (seenAddons.has(addonKey)) {
        return { ok: false, code: 'bad_quote', error: `The add-on ${addonKey} appears twice, and would be charged twice.` };
      }
      seenAddons.add(addonKey);
    }
    normalized.push({ id, label, amount: round2(amount), kind, ...(typeof line.unit === 'string' ? { unit: line.unit } : {}) });
  }
  // The subtotal is the one-time total, the same definition the screen builds and the printable
  // document prints: a recurring line is not part of what the client pays once. Summing every line
  // made a correct retainer quote fail its own arithmetic check.
  const isRecurring = (line: QuoteLine) => RECURRING_UNITS.has(line.unit ?? '');
  const subtotal = round2(normalized.filter((line) => !isRecurring(line)).reduce((sum, line) => sum + line.amount, 0));
  // Two definitions have been in the tree: the screen's one-time subtotal, and the save's older
  // "sum of every line". Both are accepted here so a quote built by either is not refused, and
  // neither is silently reinterpreted; anything else is a real arithmetic disagreement.
  const recurringSum = round2(normalized.filter((line) => isRecurring(line)).reduce((sum, line) => sum + line.amount, 0));
  const acceptedSubtotals = new Set([subtotal, round2(subtotal + recurringSum)]);
  if (!isMoney(Number(raw.subtotal)) || !acceptedSubtotals.has(round2(Number(raw.subtotal)))) {
    return { ok: false, code: 'lines_do_not_add_up', error: 'The subtotal is not the sum of the quote lines.' };
  }

  const tierLines = normalized.filter((line) => line.kind === 'tier');
  if (tierLines.length !== 1) {
    return { ok: false, code: 'bad_quote', error: 'A quote has exactly one tier line.' };
  }
  const tierLine = tierLines[0];
  if (!tierLine || round2(tierLine.amount) !== round2(published.tierPrice)) {
    return { ok: false, code: 'price_changed', error: 'The tier price changed since this quote was built. Reload the price list.' };
  }
  for (const line of normalized.filter((entry) => entry.kind === 'addon')) {
    const addonId = line.id.startsWith('addon:') ? line.id : `addon:${line.id}`;
    if (!published.addonPrices.has(addonId)) {
      return { ok: false, code: 'price_changed', error: `The add-on ${addonId} is not on the published price list.` };
    }
    const publishedPrice = published.addonPrices.get(addonId) ?? null;
    if (publishedPrice !== null && round2(line.amount) !== round2(publishedPrice)) {
      return { ok: false, code: 'price_changed', error: 'An add-on price changed since this quote was built. Reload the price list.' };
    }
  }

  const discountRaw = raw.discount === null || raw.discount === undefined ? null : asRecord(raw.discount);
  let discount: QuoteSnapshot['discount'] = null;
  let discountTotal = 0;
  if (discountRaw) {
    const kind = text(discountRaw.kind, 10);
    const value = Number(discountRaw.value);
    const reason = text(discountRaw.reason, 300);
    const actor = text(discountRaw.actor, 160);
    if ((kind !== 'percent' && kind !== 'amount') || !Number.isFinite(value) || value <= 0) {
      return { ok: false, code: 'bad_quote', error: 'A discount needs a kind and a positive value.' };
    }
    if (!reason || !actor) {
      return { ok: false, code: 'bad_quote', error: 'A discount needs a reason and the name of whoever gave it.' };
    }
    if (kind === 'percent' && value > 100) return { ok: false, code: 'bad_quote', error: 'A percentage discount cannot exceed 100.' };
    if (kind === 'amount' && value > subtotal) return { ok: false, code: 'bad_quote', error: 'A discount cannot exceed the subtotal.' };
    discountTotal = round2(kind === 'percent' ? (subtotal * value) / 100 : value);
    discount = { amount: discountTotal, kind, value, reason, actor };
  }
  const total = round2(subtotal - discountTotal);
  // Same two definitions as the subtotal: the total is either the one-time subtotal minus the
  // discount, or the older total that carried the recurring lines as well.
  const acceptedTotals = new Set([total, round2(subtotal + recurringSum - discountTotal)]);
  if (!isMoney(Number(raw.total)) || !acceptedTotals.has(round2(Number(raw.total)))) {
    return { ok: false, code: 'lines_do_not_add_up', error: 'The total is not the subtotal minus the discount.' };
  }
  // Recomputed from the lines, never trusted from the client: a quote that says nothing is due
  // monthly while a 750/month line sits on it understates the deal it is asking the client to sign.
  const sumUnits = (unit: string) =>
    round2(normalized.filter((line) => (line.unit ?? '') === unit).reduce((sum, line) => sum + line.amount, 0));
  const monthlyFromLines = sumUnits('per_month');
  const yearlyFromLines = sumUnits('per_year');
  // The tier floor is a server rule: the screen enforces it, and a payload built by hand used to be
  // stored below it. The floor arrives from the published price kit through the caller, so this
  // module stays free of the kit and there is still only one copy of the number.
  const floor = published.tierFloor ?? null;
  if (floor !== null && total < floor) {
    return { ok: false, code: 'discount_below_floor', error: `A discount cannot take this tier below its floor of ${floor}.` };
  }
  const monthlyTotal = monthlyFromLines > 0 ? monthlyFromLines : (raw.monthlyTotal === undefined || raw.monthlyTotal === null ? undefined : Number(raw.monthlyTotal));
  const yearlyTotal = yearlyFromLines > 0 ? yearlyFromLines : (raw.yearlyTotal === undefined || raw.yearlyTotal === null ? undefined : Number(raw.yearlyTotal));
  if ((monthlyTotal !== undefined && !isMoney(monthlyTotal)) || (yearlyTotal !== undefined && !isMoney(yearlyTotal))) {
    return { ok: false, code: 'bad_quote', error: 'A recurring total cannot be negative.' };
  }
  // No default: a quote that names no currency used to be stored as EGP, which is a price the client
  // never agreed to in a document that says nothing about currency.
  const currency = text(raw.currency, 8);
  if (currency !== QUOTE_CURRENCY) {
    return { ok: false, code: 'unsupported_currency', error: `Proposals are priced in ${QUOTE_CURRENCY}; ${currency} has no published price list.` };
  }
  const validityDays = Math.trunc(Number(raw.validityDays));
  if (!Number.isFinite(validityDays) || validityDays < 1 || validityDays > 365) {
    return { ok: false, code: 'bad_quote', error: 'Validity has to be between 1 and 365 days.' };
  }
  return {
    ok: true,
    quote: {
      currency,
      lines: normalized,
      subtotal,
      discount,
      total,
      ...(monthlyTotal === undefined ? {} : { monthlyTotal: round2(monthlyTotal) }),
      ...(yearlyTotal === undefined ? {} : { yearlyTotal: round2(yearlyTotal) }),
      validityDays,
      notes: Array.isArray(raw.notes) ? raw.notes.map((note) => text(note, 500)).filter(Boolean) : [],
    },
  };
}
