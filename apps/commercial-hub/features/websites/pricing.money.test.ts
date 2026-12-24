import { describe, expect, it } from 'vitest';
import { PricingError, buildQuote, tierFloor, tierPrice } from './pricing';

/**
 * The money cases for the quote builder: every number a client can be shown, pinned.
 *
 * Each case states the business rule it protects in one line, so a failure says what went wrong
 * rather than only that two numbers differ. The ones marked DECISION are rules the product states
 * somewhere but the code has not settled; they are written as the rule reads, not as the code behaves.
 */

const errorCode = (input: Parameters<typeof buildQuote>[0]): string | null => {
  try {
    buildQuote(input);
    return null;
  } catch (error) {
    return error instanceof PricingError ? error.code : 'not_a_pricing_error';
  }
};

const design = 'tier:t0-design';
const start = 'tier:t1-start';

describe('the one-time subtotal', () => {
  it('is the sum of the one-time lines, and the total is that subtotal minus the discount', () => {
    const quote = buildQuote({
      tierId: start,
      addonIds: ['addon:animation', 'addon:copywriting'],
      discount: { kind: 'amount', value: 1000, reason: 'عميل قديم', actor: 'mostafa' },
    });
    const sum = quote.lines.reduce((total, line) => total + line.amount, 0);
    expect(quote.subtotal).toBe(sum);
    expect(quote.total).toBe(quote.subtotal - (quote.discount?.amount ?? 0));
  });

  it('leaves recurring lines out of the one-time subtotal and out of the discount', () => {
    // The price list sells maintenance per month; it is not part of the project price.
    const quote = buildQuote({
      tierId: start,
      addonIds: ['addon:maintenance', 'addon:hosting-domain'],
      discount: { kind: 'amount', value: 900, reason: 'نطاق متفق', actor: 'mostafa' },
    });
    expect(quote.subtotal).toBe(12900);
    expect(quote.total).toBe(12000);
    expect(quote.monthlyTotal).toBe(750);
    expect(quote.yearlyTotal).toBe(3900);
  });
});

describe('the discount', () => {
  it('DECISION: a referral is 10% of everything one-time, not of the build value the kit names', () => {
    // KIT.client_facing.discounts.promos[promo:referral].conditions_ar:
    // "يتحسب على قيمة البناء مش على الإضافات" - the referral is 10% of the build, not of the add-ons.
    // 10% of the 12,900 tier is 1,290. The code takes 10% of 27,900 = 2,790.
    const quote = buildQuote({
      tierId: start,
      addonIds: ['addon:branding'],
      discount: { kind: 'percent', value: 10, reason: 'ترشيح من عميل', actor: 'mostafa' },
    });
    // Left as it is on purpose: the kit's Arabic condition says the referral is computed on the build
    // value, the code computes it on the whole one-time subtotal, and the difference is 1,500 EGP per
    // referral. Which one is right is the owner's decision, so this case records today's number.
    expect(quote.discount?.amount).toBe(2790);
  });

  it('cannot exceed the total discount the price list publishes', () => {
    // KIT.client_facing.discounts.max_total_percent is 20. Nothing in the code reads it: a 50% manual
    // discount on a tier above its floor is accepted, so the published ceiling is not a ceiling.
    expect(errorCode({
      tierId: 'tier:t2-dashboard',
      addonIds: ['addon:branding'],
      discount: { kind: 'percent', value: 50, reason: 'خصم كبير', actor: 'mostafa' },
    })).toBe('discount_over_published_max');
  });

  it('never takes a quote below the tier floor, and lands on the floor exactly', () => {
    const floor = tierFloor(start);
    expect(floor).toBe(7000);
    const atFloor = buildQuote({
      tierId: start,
      addonIds: [],
      discount: { kind: 'amount', value: 12900 - (floor ?? 0), reason: 'عرض إطلاق', actor: 'mostafa' },
    });
    expect(atFloor.total).toBe(floor);
    expect(errorCode({
      tierId: start,
      addonIds: [],
      discount: { kind: 'amount', value: 12900 - (floor ?? 0) + 1, reason: 'عرض إطلاق', actor: 'mostafa' },
    })).toBe('discount_below_floor');
  });

  it('lets a tier with no published floor be given away entirely', () => {
    const quote = buildQuote({
      tierId: design,
      addonIds: [],
      discount: { kind: 'amount', value: tierPrice(design).price, reason: 'عميل تجريبي', actor: 'mostafa' },
    });
    expect(quote.total).toBe(0);
  });

  it('rounds a half piastre up, the same way on every discount', () => {
    // 0.035% of 8,500 is 2.975: two and a half piastres. Money rounds the half up: 2.98.
    const half = buildQuote({
      tierId: design,
      addonIds: [],
      discount: { kind: 'percent', value: 0.035, reason: 'تسوية', actor: 'mostafa' },
    });
    expect(half.discount?.amount).toBe(2.98);
    // 12.345% of 12,900 is 1,592.505: again a half piastre, again up.
    const second = buildQuote({
      tierId: start,
      addonIds: [],
      discount: { kind: 'percent', value: 12.345, reason: 'تسوية', actor: 'mostafa' },
    });
    expect(second.discount?.amount).toBe(1592.51);
  });
});

describe('quantities and units', () => {
  it('adds no page line for zero extra pages', () => {
    const quote = buildQuote({ tierId: start, addonIds: [], extraPages: 0 });
    expect(quote.lines.some((line) => line.kind === 'pages')).toBe(false);
  });

  it('ignores a negative page count instead of crediting pages', () => {
    const quote = buildQuote({ tierId: start, addonIds: [], extraPages: -5 });
    expect(quote.lines.some((line) => line.kind === 'pages')).toBe(false);
    expect(quote.subtotal).toBe(12900);
  });

  it('DECISION: any page count is priced, while the table caps at 200 and the screen at 60', () => {
    // Three layers disagree today and the number is the owner's to choose: 0042_commercial_proposals.sql
    // allows 0-200 extra pages, the screen offers 60, and the module prices any count. This records the
    // module's behaviour so the disagreement is visible rather than assumed away.
    const quote = buildQuote({ tierId: start, addonIds: [], extraPages: 500 });
    const pages = quote.lines.find((line) => line.kind === 'pages');
    expect(pages?.amount).toBe(600_000);
  });

  it('DECISION: a fractional page count is floored today, and could be refused instead', () => {
    // Two pages and a half is a typo, not a quantity. Today 2.7 becomes 2 pages at 2,400 EGP.
    const quote = buildQuote({ tierId: start, addonIds: [], extraPages: 2.7 });
    const pages = quote.lines.find((line) => line.kind === 'pages');
    expect(pages?.amount).toBe(2400);
    expect(quote.lines.find((line) => line.kind === 'pages')?.label).toContain('2');
  });
});

describe('the tier the screen asks for', () => {
  it('prices the published plan id the proposals screen passes', () => {
    // apps/commercial-hub/features/proposals/ProposalsView.tsx starts at tierId 'start' and offers the
    // published plan ids ('design' | 'start' | 'dashboard' | 'store'). buildQuote only knows the kit's
    // own ids ('tier:t1-start'), so the composer throws unknown_tier and no proposal can be priced.
    const plans = [{ id: 'start' as const, nameEn: 'Starter site', nameAr: 'موقع بداية', priceEgp: 12900, includesEn: [], includesAr: [], deliveryDays: 14 }];
    const quote = buildQuote({ tierId: 'start', addonIds: [], published: { plans, addons: [] } });
    expect(quote.subtotal).toBe(12900);
  });

  it('takes the price from the published list, not from the kit', () => {
    const plans = [{ id: 'start' as const, nameEn: 'Starter site', nameAr: 'موقع بداية', priceEgp: 13300, includesEn: [], includesAr: [], deliveryDays: 14 }];
    const quote = buildQuote({ tierId: start, addonIds: [], published: { plans, addons: [] } });
    expect(quote.subtotal).toBe(13300);
  });
});
