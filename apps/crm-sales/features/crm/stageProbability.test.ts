import { describe, expect, it } from 'vitest';
import { stageProbability } from './stageProbability';

describe('sales stage forecast defaults', () => {
  it('uses the existing transition weights including terminal stages', () => {
    expect(['new', 'contacted', 'qualified', 'proposal_demo', 'negotiation', 'won', 'lost', 'deferred']
      .map((code) => stageProbability(code))).toEqual([10, 20, 40, 60, 80, 100, 0, 25]);
  });
  it('does not invent a weight for a custom stage', () => {
    expect(stageProbability('custom')).toBeNull();
    expect(stageProbability('custom', 35)).toBe(35);
  });
});
