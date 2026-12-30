import { describe, expect, it } from 'vitest';
import type { BusinessCoverage } from '@aqar/contracts/business-profile';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { suggestFromRequirements } from './fromRequirements';

const coverage: BusinessCoverage = {
  requirements: ['Booking', 'Payments', 'Unmapped', 'Later', 'Removed'],
  links: [
    { requirement: 'Booking', systemId: 's1' }, { requirement: 'Payments', systemId: 's2' },
    { requirement: 'Later', systemId: 's3' }, { requirement: 'Removed', systemId: 's4' },
  ],
  systems: [
    { id: 's1', nameAr: 'حجز', nameEn: 'Booking', stance: 'build', service: { kind: 'plan', id: 'start', nameAr: 'بداية', nameEn: 'Start', priceEgp: 100 } },
    { id: 's2', nameAr: 'دفع', nameEn: 'Payments', stance: 'connect', service: { kind: 'addon', id: 'pay', nameAr: 'دفع', nameEn: 'Pay', priceEgp: 20 } },
    { id: 's3', nameAr: 'لاحقًا', nameEn: 'Later', stance: 'later', service: { kind: 'plan', id: 'store', nameAr: 'متجر', nameEn: 'Store', priceEgp: 200 } },
    { id: 's4', nameAr: 'قديم', nameEn: 'Removed', stance: 'build', service: { kind: 'addon', id: 'old', nameAr: 'قديم', nameEn: 'Old', priceEgp: 10 } },
  ],
};
const published = {
  plans: [{ id: 'start' }, { id: 'store' }] as WebsitePlan[],
  addons: [{ id: 'pay', priceEgp: 20 }] as WebsiteAddon[],
};

describe('explicit requirement suggestions', () => {
  it('explains linked services and leaves unlinked, deferred and unpublished work unselected', () => {
    const result = suggestFromRequirements(coverage, published);
    expect(result.planChoices).toEqual(['start']);
    expect(result.addonIds).toEqual(['pay']);
    expect(result.reasons.map(r => r.state)).toEqual(['suggested', 'suggested', 'unlinked', 'unavailable', 'unavailable']);
  });

  it('returns competing plans for a human choice without ranking them by price', () => {
    const result = suggestFromRequirements({
      requirements: ['A', 'B'], links: [{ requirement: 'A', systemId: 's1' }, { requirement: 'B', systemId: 's5' }],
      systems: [...coverage.systems, { id: 's5', nameAr: 'متجر', nameEn: 'Store', stance: 'build',
        service: { kind: 'plan', id: 'store', nameAr: 'متجر', nameEn: 'Store', priceEgp: 200 } }],
    }, published);
    expect(result.planChoices).toEqual(['start', 'store']);
    expect(result.planCoverage).toEqual([
      { id: 'start', linkedRequirements: ['A'] },
      { id: 'store', linkedRequirements: ['B'] },
    ]);
  });

  it('orders plans by reviewed links and never invents coverage from price', () => {
    const result = suggestFromRequirements({
      requirements: ['A', 'B', 'C'],
      links: [{ requirement: 'A', systemId: 's1' }, { requirement: 'B', systemId: 's5' }, { requirement: 'C', systemId: 's5' }],
      systems: [...coverage.systems, { id: 's5', nameAr: 'متجر', nameEn: 'Store', stance: 'build',
        service: { kind: 'plan', id: 'store', nameAr: 'متجر', nameEn: 'Store', priceEgp: 200 } }],
    }, published);
    expect(result.planCoverage).toEqual([
      { id: 'store', linkedRequirements: ['B', 'C'] },
      { id: 'start', linkedRequirements: ['A'] },
    ]);
  });
});
