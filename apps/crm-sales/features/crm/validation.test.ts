import { describe, expect, it } from 'vitest';
import { quickAddSchema } from './validation';

const input = { companyName: 'منتجع النخيل', sectorId: 'sec_hotels', countryId: 'ctr_eg' };

describe('the quick add input', () => {
  it('accepts the required fields, with or without a demo address', () => {
    expect(quickAddSchema.safeParse(input).success).toBe(true);
    expect(quickAddSchema.safeParse({ ...input, demoUrl: 'https://demo.aqarcode.com/nakheel' }).success).toBe(true);
  });

  it('refuses a company with no name', () => {
    expect(quickAddSchema.safeParse({ ...input, companyName: '  ' }).success).toBe(false);
  });
});
