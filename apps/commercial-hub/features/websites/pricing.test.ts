import { describe, expect, it } from 'vitest';
import { PricingError, addonPrice, buildQuote, promoEligible, promos, tierFloor, tierPrice } from './pricing';
import { KIT } from './websitesData';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';

/**
 * The quote numbers come from one function, so these tests are the contract: the list price is the list
 * price, a discount cannot invent money, and nothing is rounded twice.
 */
describe('buildQuote', () => {
  it('refuses missing dependencies and conflicting add-ons from the published catalog', () => {
    const published = {
      plans: [{ id: 'start', nameAr: 'بداية', nameEn: 'Start', priceEgp: 100 }] as WebsitePlan[],
      addons: [
        { id: 'addon:a', nameAr: 'أ', nameEn: 'A', priceEgp: 10, unit: 'per_project', requiresIds: ['addon:b'], excludesIds: ['addon:c'] },
        { id: 'addon:b', nameAr: 'ب', nameEn: 'B', priceEgp: 10, unit: 'per_project' },
        { id: 'addon:c', nameAr: 'ج', nameEn: 'C', priceEgp: 10, unit: 'per_project' },
      ] as WebsiteAddon[],
    };
    for (const ids of [['addon:a'], ['addon:a', 'addon:b', 'addon:c']]) {
      expect(() => buildQuote({ tierId: 'start', addonIds: ids, published }))
        .toThrow(expect.objectContaining({ code: 'addon_rule' }));
    }
    expect(buildQuote({ tierId: 'start', addonIds: ['addon:a', 'addon:b'], published }).total).toBe(120);
  });
  it('prices a tier at exactly the list price', () => {
    const tier = tierPrice('tier:t1-start');
    const quote = buildQuote({ tierId: 'tier:t1-start', addonIds: [] });
    expect(quote.lines).toHaveLength(1);
    expect(quote.subtotal).toBe(tier.price);
    expect(quote.total).toBe(tier.price);
    expect(quote.currency).toBe('EGP');
  });

  it('adds add-ons at their own list prices and sums once', () => {
    const a = addonPrice('addon:animation');
    const b = addonPrice('addon:copywriting');
    const quote = buildQuote({ tierId: 'tier:t1-start', addonIds: ['addon:animation', 'addon:copywriting'] });
    expect(quote.subtotal).toBe(tierPrice('tier:t1-start').price + a.price + b.price);
  });

  it('applies a percentage discount to the subtotal, keeping the reason and the name', () => {
    const quote = buildQuote({
      tierId: 'tier:t1-start',
      addonIds: [],
      discount: { kind: 'percent', value: 10, reason: 'عميل قديم', actor: 'mostafa' },
    });
    expect(quote.discount?.amount).toBe(Math.round(quote.subtotal * 10) / 100);
    expect(quote.discount?.reason).toBe('عميل قديم');
    expect(quote.discount?.actor).toBe('mostafa');
    expect(quote.total).toBe(Math.round((quote.subtotal - quote.discount!.amount) * 100) / 100);
  });

  it('never lets a discount take a quote below the tier floor', () => {
    const tier = tierPrice('tier:t1-start');
    const floor = tierFloor('tier:t1-start')!;
    // Landing exactly on the floor is allowed...
    const atFloor = buildQuote({
      tierId: 'tier:t1-start',
      addonIds: [],
      discount: { kind: 'amount', value: tier.price - floor, reason: 'عرض إطلاق', actor: 'mostafa' },
    });
    expect(atFloor.total).toBe(floor);
    // ...one pound under it is not.
    let caught: PricingError | null = null;
    try {
      buildQuote({
        tierId: 'tier:t1-start',
        addonIds: [],
        discount: { kind: 'amount', value: tier.price - floor + 1, reason: 'عرض إطلاق', actor: 'mostafa' },
      });
    } catch (err) {
      caught = err as PricingError;
    }
    expect(caught?.code).toBe('discount_below_floor');
    // A tier with no published floor can be given away entirely.
    const design = buildQuote({
      tierId: 'tier:t0-design',
      addonIds: [],
      discount: { kind: 'amount', value: tierPrice('tier:t0-design').price, reason: 'عميل تجريبي', actor: 'mostafa' },
    });
    expect(design.total).toBe(0);
  });

  it('publishes the five catalogue discounts and each tier floor', () => {
    const list = promos();
    expect(list).toHaveLength(5);
    expect(list.every((promo) => promo.percent > 0 && promo.conditions_ar.length > 0)).toBe(true);
    expect(Math.max(...list.map((promo) => promo.percent))).toBeLessThanOrEqual(
      Number(KIT.client_facing?.discounts?.max_total_percent ?? 100),
    );
    expect(tierFloor('tier:t1-start')).toBe(7000);
    expect(tierFloor('tier:t0-design')).toBeNull();
  });

  it('names each refusal with a code the screen can translate', () => {
    const codeOf = (input: Parameters<typeof buildQuote>[0]) => {
      try {
        buildQuote(input);
        return null;
      } catch (err) {
        return (err as PricingError).code;
      }
    };
    expect(codeOf({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 5, reason: '', actor: 'x' } })).toBe('discount_needs_attribution');
    expect(codeOf({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 0, reason: 'ok', actor: 'x' } })).toBe('discount_not_positive');
    expect(codeOf({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 120, reason: 'ok', actor: 'x' } })).toBe('discount_percent_over_100');
    expect(codeOf({ tierId: 'tier:nope', addonIds: [] })).toBe('unknown_tier');
  });
});

describe('billing units', () => {
  it('quotes monthly and annual fees separately and does not discount them', () => {
    const quote = buildQuote({ tierId:'tier:t1-start', addonIds:['addon:social-monthly','addon:hosting-domain'],
      discount:{kind:'amount',value:900,reason:'Signed scope',actor:'Owner'} });
    expect(quote.subtotal).toBe(12900);
    expect(quote.total).toBe(12000);
    expect(quote.monthlyTotal).toBe(15000);
    expect(quote.yearlyTotal).toBe(3900);
    expect(quote.lines[1]).toMatchObject({ amount:15000,unit:'per_month' });
  });
  it('uses edited names and leaves hourly rates out of totals', () => {
    const plans = [{ id:'start' as const, nameEn:'Published plan', nameAr:'باقة', priceEgp:13300, includesEn:[], includesAr:[], deliveryDays:3 }];
    const addon = { id:'addon:hourly', nameEn:'Published hourly name', nameAr:'سعر ساعة', includesAr:[], includesEn:[], unit:'per_hour', priceEgp:500, unitSuffixEn:'per hour', unitSuffixAr:'بالساعة' };
    const input = { tierId:'tier:t1-start', addonIds:[addon.id], published:{ plans, addons:[addon] } };
    const quote = buildQuote(input);
    expect(quote.total).toBe(13300);
    expect(quote.monthlyTotal).toBe(0);
    expect(quote.lines[1]).toMatchObject({ amount:500, unit:'per_hour', nameEn:'Published hourly name' });
    expect(() => buildQuote({...input, published:{plans, addons:[{...addon, priceEgp:null}]}})).toThrow(/separate quote/);
  });
});

/**
 * A promotion's requirement lives in the price list, and a percentage discount cannot carry it: once
 * the discount is a number, an eligible use and an ineligible one price identically. These tests pin
 * the decision the quote builder makes before it applies anything.
 */
describe('promotion eligibility', () => {
  const bundle = promos().find((promo) => promo.id === 'promo:bundle');

  it('refuses a promotion whose required add-on is not on the quote', () => {
    expect(bundle).toBeDefined();
    expect(promoEligible(bundle!, [])).toBe(false);
    expect(promoEligible(bundle!, ['pages-extra'])).toBe(false);
  });

  it('accepts a promotion when one of the add-ons it names is on the quote', () => {
    // The promotion names its add-ons bare and the catalogue carries them prefixed; the quote carries the
    // catalogue's ids, so the comparison has to be on the identifier rather than the literal string.
    expect(promoEligible(bundle!, ['addon:maintenance'])).toBe(true);
    expect(promoEligible(bundle!, ['addon:seo-monthly'])).toBe(true);
    expect(promoEligible(bundle!, ['addon:photography'])).toBe(false);
    expect(promoEligible(bundle!, ['maintenance'])).toBe(true);
  });

  it('accepts a promotion that states no requirement', () => {
    const open = promos().find((promo) => !promo.requiresAnyAddon?.length);
    expect(open).toBeDefined();
    expect(promoEligible(open!, [])).toBe(true);
  });
});
