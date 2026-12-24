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

export type QuoteErrorCode = 'bad_quote' | 'price_changed' | 'lines_do_not_add_up' | 'unsupported_currency';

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

export function checkQuote(input: unknown, published: { tierPrice: number; addonPrices: Map<string, number | null> }): QuoteCheck {
  const raw = asRecord(input);
  const lines = Array.isArray(raw.lines) ? raw.lines.map(asRecord) : null;
  if (!lines || lines.length === 0) return { ok: false, code: 'bad_quote', error: 'A quote needs at least one line.' };
  const normalized: QuoteLine[] = [];
  for (const line of lines) {
    const id = text(line.id, 120);
    const label = text(line.label, 300);
    const amount = Number(line.amount);
    const kind = text(line.kind, 20);
    if (!id || !label || !isMoney(amount) || !kind) {
      return { ok: false, code: 'bad_quote', error: 'Every line needs an id, a label and a non-negative amount.' };
    }
    normalized.push({ id, label, amount: round2(amount), kind, ...(typeof line.unit === 'string' ? { unit: line.unit } : {}) });
  }
  const subtotal = round2(normalized.reduce((sum, line) => sum + line.amount, 0));
  if (!isMoney(Number(raw.subtotal)) || round2(Number(raw.subtotal)) !== subtotal) {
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
  if (!isMoney(Number(raw.total)) || round2(Number(raw.total)) !== total) {
    return { ok: false, code: 'lines_do_not_add_up', error: 'The total is not the subtotal minus the discount.' };
  }
  const monthlyTotal = raw.monthlyTotal === undefined || raw.monthlyTotal === null ? undefined : Number(raw.monthlyTotal);
  const yearlyTotal = raw.yearlyTotal === undefined || raw.yearlyTotal === null ? undefined : Number(raw.yearlyTotal);
  if ((monthlyTotal !== undefined && !isMoney(monthlyTotal)) || (yearlyTotal !== undefined && !isMoney(yearlyTotal))) {
    return { ok: false, code: 'bad_quote', error: 'A recurring total cannot be negative.' };
  }
  const currency = text(raw.currency, 8) || QUOTE_CURRENCY;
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
