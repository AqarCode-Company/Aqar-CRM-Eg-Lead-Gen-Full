import { describe, expect, it } from 'vitest';
import { PricingError, addonPrice, buildQuote, tierPrice } from './pricing';

/**
 * The quote numbers come from one function, so these tests are the contract: the list price is the list
 * price, a discount cannot invent money, and nothing is rounded twice.
 */
describe('buildQuote', () => {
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

  it('never lets a discount take a quote below zero', () => {
    // A full discount is legitimate and lands exactly on zero...
    const free = buildQuote({
      tierId: 'tier:t1-start',
      addonIds: [],
      discount: { kind: 'amount', value: tierPrice('tier:t1-start').price, reason: 'عميل تجريبي', actor: 'mostafa' },
    });
    expect(free.discount?.amount).toBe(free.subtotal);
    expect(free.total).toBe(0);
    // ...and a discount bigger than the subtotal is refused, not silently shrunk to it.
    let caught: PricingError | null = null;
    try {
      buildQuote({
        tierId: 'tier:t1-start',
        addonIds: [],
        discount: { kind: 'amount', value: 10_000_000, reason: 'خطأ إدخال', actor: 'mostafa' },
      });
    } catch (err) {
      caught = err as PricingError;
    }
    expect(caught?.code).toBe('discount_fixed_over_subtotal');
  });

  it('refuses a discount with no reason or no name, and one above 100%', () => {
    expect(() => buildQuote({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 5, reason: '', actor: 'x' } })).toThrow(PricingError);
    expect(() => buildQuote({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 5, reason: 'ok', actor: '' } })).toThrow(PricingError);
    expect(() => buildQuote({ tierId: 'tier:t1-start', addonIds: [], discount: { kind: 'percent', value: 120, reason: 'ok', actor: 'x' } })).toThrow(PricingError);
  });

  it('refuses a tier or an add-on it does not have', () => {
    expect(() => buildQuote({ tierId: 'tier:nope', addonIds: [] })).toThrow(PricingError);
    expect(() => buildQuote({ tierId: 'tier:t1-start', addonIds: ['addon:nope'] })).toThrow(PricingError);
  });

  it('prices extra pages at the tier own rate', () => {
    const withPages = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: 2 });
    const pagesLine = withPages.lines.find((line) => line.kind === 'pages');
    expect(pagesLine?.amount).toBe(2400);
    expect(withPages.subtotal).toBe(tierPrice('tier:t1-start').price + 2400);
  });

  it('ignores a negative page count instead of subtracting money', () => {
    const quote = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: -3 });
    expect(quote.lines.some((line) => line.kind === 'pages')).toBe(false);
    expect(quote.subtotal).toBe(tierPrice('tier:t1-start').price);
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
