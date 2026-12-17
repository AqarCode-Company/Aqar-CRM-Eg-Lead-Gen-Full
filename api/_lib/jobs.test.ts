import { describe, expect, it } from 'vitest';
import { planJobItems } from './jobs.js';

describe('planning an extraction run', () => {
  it('queues one item per company that has a site, and skips the ones without', () => {
    const items = planJobItems(
      [
        { id: 'a', website: 'https://a.example' },
        { id: 'b', website: null },
        { id: 'c', website: '  ' },
        { id: 'd', website: 'https://d.example' },
      ],
      1,
    );
    expect(items.map((item) => item.companyId)).toEqual(['a', 'd']);
    expect(items.every((item) => item.status === 'pending')).toBe(true);
  });

  it('reads a domain once, however many properties list it', () => {
    const items = planJobItems(
      [
        { id: 'a1', website: 'https://chain.example/hotel-1' },
        { id: 'a2', website: 'https://chain.example/hotel-2' },
        { id: 'a3', website: 'http://www.chain.example/hotel-3' },
      ],
      1,
    );
    expect(items.filter((item) => item.status === 'pending')).toHaveLength(1);
    expect(items.filter((item) => item.status === 'skipped')).toHaveLength(2);
  });

  it('honours a higher cap without exceeding it', () => {
    const companies = Array.from({ length: 5 }, (_, index) => ({
      id: `c${index}`,
      website: 'https://chain.example/hotel',
    }));
    expect(planJobItems(companies, 2).filter((item) => item.status === 'pending')).toHaveLength(2);
    expect(planJobItems(companies, 10).filter((item) => item.status === 'pending')).toHaveLength(5);
  });

  it('never drops a company whose address cannot be parsed', () => {
    const items = planJobItems([{ id: 'odd', website: 'not a url' }], 1);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ companyId: 'odd', status: 'pending' });
  });

  it('keeps the cap between one and ten whatever it is given', () => {
    const companies = Array.from({ length: 12 }, (_, index) => ({ id: `c${index}`, website: 'https://one.example' }));
    expect(planJobItems(companies, 0).filter((item) => item.status === 'pending')).toHaveLength(1);
    expect(planJobItems(companies, 99).filter((item) => item.status === 'pending')).toHaveLength(10);
  });
});
