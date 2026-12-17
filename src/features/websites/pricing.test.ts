import { describe, expect, it } from 'vitest';
import { PricingError, addonPrice, buildQuote, promos, tierFloor, tierPrice } from './pricing';
import { KIT } from './websitesData';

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
