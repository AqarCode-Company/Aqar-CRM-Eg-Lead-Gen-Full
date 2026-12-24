import { describe, expect, it } from 'vitest';
import { checkQuote } from './commercialQuote.js';

/**
 * The money cases for the save: what the server accepts from a client that may not be the screen.
 *
 * `checkQuote` is the only gate between a tab and a stored proposal, so every case here is a payload
 * the API would accept today unless the case says otherwise.
 */

const published = { tierPrice: 12900, addonPrices: new Map<string, number | null>([['addon:maintenance', 750], ['addon:branding', 15000]]) };

const base = {
  currency: 'EGP',
  lines: [{ id: 'tier:t1-start', label: 'موقع بداية', amount: 12900, kind: 'tier' }],
  subtotal: 12900,
  discount: null,
  total: 12900,
  validityDays: 14,
  notes: [],
};

describe('the quote the screen actually builds', () => {
  it('accepts the payload buildQuote emits for a monthly add-on', () => {
    // apps/commercial-hub/features/websites/pricing.ts emits subtotal 12,900 / total 12,900 /
    // monthlyTotal 750 for tier:t1-start + addon:maintenance (pricing.money.test.ts pins those).
    // checkQuote sums every line into the subtotal, so it answers lines_do_not_add_up and the save is
    // refused: no proposal with a retainer can be saved from the screen at all.
    const checked = checkQuote({
      ...base,
      lines: [...base.lines, { id: 'addon:maintenance', label: 'صيانة', amount: 750, kind: 'addon', unit: 'per_month' }],
      monthlyTotal: 750,
    }, published);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.quote.subtotal).toBe(12900);
      expect(checked.quote.monthlyTotal).toBe(750);
    }
  });

  it('recomputes the recurring total from the per_month lines instead of trusting the client', () => {
    // A quote that says nothing is due monthly while a 750/month line is on it understates the deal.
    const checked = checkQuote({
      ...base,
      lines: [...base.lines, { id: 'addon:maintenance', label: 'صيانة', amount: 750, kind: 'addon', unit: 'per_month' }],
      subtotal: 13650,
      total: 13650,
      monthlyTotal: 0,
    }, published);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.quote.monthlyTotal).toBe(750);
  });
});

describe('lines', () => {
  it('refuses the same add-on twice, which charges it twice', () => {
    const checked = checkQuote({
      ...base,
      lines: [
        ...base.lines,
        { id: 'addon:maintenance', label: 'صيانة', amount: 750, kind: 'addon', unit: 'per_month' },
        { id: 'addon:maintenance', label: 'صيانة', amount: 750, kind: 'addon', unit: 'per_month' },
      ],
      subtotal: 14400,
      total: 14400,
      monthlyTotal: 1500,
    }, published);
    expect(checked).toMatchObject({ ok: false, code: 'bad_quote' });
  });

  it('refuses a line amount with more than two decimals instead of silently rounding it', () => {
    // A piastre is the smallest unit. 100.005 is not money; the check rounds it to 100.01 and stores it.
    const checked = checkQuote({
      ...base,
      lines: [...base.lines, { id: 'pages', label: 'صفحة زيادة', amount: 100.005, kind: 'pages' }],
      subtotal: 13000.01,
      total: 13000.01,
    }, published);
    expect(checked).toMatchObject({ ok: false, code: 'bad_quote' });
  });

  it('refuses a line priced in another currency', () => {
    // The document is EGP; a line that names USD has no exchange rate here, so its number cannot be
    // added to an EGP subtotal as if it were pounds.
    const checked = checkQuote({
      ...base,
      lines: [...base.lines, { id: 'pages', label: 'extra pages', amount: 1000, kind: 'pages', currency: 'USD' }],
      subtotal: 13900,
      total: 13900,
    }, published);
    expect(checked).toMatchObject({ ok: false, code: 'unsupported_currency' });
  });

  it('refuses an amount the money column cannot hold', () => {
    // subtotal_egp is numeric(12,2): 9,999,999,999.99 is the largest it stores. 1e10 is accepted here
    // and then fails the insert with a numeric overflow, which is a 500, not a refusal.
    const checked = checkQuote({
      ...base,
      lines: [...base.lines, { id: 'pages', label: 'صفحة زيادة', amount: 1e10, kind: 'pages' }],
      subtotal: 12900 + 1e10,
      total: 12900 + 1e10,
    }, published);
    expect(checked).toMatchObject({ ok: false, code: 'bad_quote' });
  });
});

describe('currency', () => {
  it('refuses a quote that names no currency instead of assuming EGP', () => {
    const { currency: _currency, ...withoutCurrency } = base;
    expect(checkQuote(withoutCurrency, published)).toMatchObject({ ok: false, code: 'unsupported_currency' });
  });

  it('refuses a document in a currency the list does not price in', () => {
    expect(checkQuote({ ...base, currency: 'USD' }, published)).toMatchObject({ ok: false, code: 'unsupported_currency' });
  });

  it('refuses the same currency written in another case', () => {
    expect(checkQuote({ ...base, currency: 'egp' }, published)).toMatchObject({ ok: false, code: 'unsupported_currency' });
  });
});

describe('the rules the save keeps', () => {
  it('refuses a subtotal that is not the sum of the lines', () => {
    expect(checkQuote({ ...base, subtotal: 13000, total: 13000 }, published)).toMatchObject({ ok: false, code: 'lines_do_not_add_up' });
  });

  it('refuses a total that ignores the discount', () => {
    const discount = { kind: 'percent', value: 10, reason: 'عميل قديم', actor: 'mostafa' };
    expect(checkQuote({ ...base, discount, total: 12900 }, published)).toMatchObject({ ok: false, code: 'lines_do_not_add_up' });
  });

  it('refuses a tier priced from a list that is no longer published', () => {
    const lines = [{ id: 'tier:t1-start', label: 'موقع بداية', amount: 11900, kind: 'tier' }];
    expect(checkQuote({ ...base, lines, subtotal: 11900, total: 11900 }, published)).toMatchObject({ ok: false, code: 'price_changed' });
  });

  it('refuses a second tier line', () => {
    const lines = [
      { id: 'tier:t1-start', label: 'موقع بداية', amount: 12900, kind: 'tier' },
      { id: 'tier:t3-store', label: 'متجر', amount: 72000, kind: 'tier' },
    ];
    expect(checkQuote({ ...base, lines, subtotal: 84900, total: 84900 }, published)).toMatchObject({ ok: false, code: 'bad_quote' });
  });

  it('DECISION: the tier floor is enforced in the browser only, so a hand-built 100% discount is stored', () => {
    // Left as it is on purpose: whether the floor is a server rule, and where the floors would then
    // live (the database, rather than only the kit JSON), is the owner's decision and not this
    // change's. This case records today's behaviour so the gap is visible rather than assumed.
    const checked = checkQuote({
      ...base,
      discount: { kind: 'percent', value: 100, reason: 'خصم كامل', actor: 'mostafa' },
      total: 0,
    }, published);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.quote.total).toBe(0);
  });
});
