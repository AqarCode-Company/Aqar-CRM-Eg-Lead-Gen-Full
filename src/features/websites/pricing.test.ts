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
    const quote = buildQuote({
      tierId: 'tier:t1-start',
      addonIds: [],
      discount: { kind: 'amount', value: 10_000_000, reason: 'خطأ إدخال', actor: 'mostafa' },
    });
    expect(quote.discount?.amount).toBe(quote.subtotal);
    expect(quote.total).toBe(0);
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
});
