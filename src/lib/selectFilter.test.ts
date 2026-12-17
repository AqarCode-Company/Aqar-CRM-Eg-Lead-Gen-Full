import { describe, expect, it } from 'vitest';
import { filterSelectOptions, selectOptionMatches } from './selectFilter';
import { normalizeArabicText } from './normalization';

const options = [
  { value: 'c1', label: 'أحمد محمود' },
  { value: 'c2', label: 'محـــمد عبد الله' },
  { value: 'c3', label: 'شركة النيل' },
  { value: 'c4', label: 'الأقصر' },
  { value: 'c5', label: 'Cairo Office' },
  { value: 'c6', label: 'مشروع ١٢٣' },
  { value: 'c7', label: 'قطاع: عقارات', group: 'التصنيفات' },
];

const labels = (query: string) => filterSelectOptions(options, query).map((o) => o.label);

describe('Select type-ahead', () => {
  it('matches an Arabic label typed without hamza', () => {
    expect(labels('احمد')).toContain('أحمد محمود');
  });

  it('matches a label stored with hamza when the query uses a bare alef', () => {
    expect(labels('الاقصر')).toContain('الأقصر');
  });

  it('matches across a tatweel in the stored label', () => {
    expect(labels('محمد عبد')).toContain('محـــمد عبد الله');
  });

  it('matches a query that itself carries tatweel', () => {
    expect(labels('محـــمد')).toContain('محـــمد عبد الله');
  });

  it('matches taa marbuta typed as haa', () => {
    expect(labels('شركه')).toContain('شركة النيل');
  });

  it('matches Arabic-Indic digits typed as Latin', () => {
    expect(labels('123')).toContain('مشروع ١٢٣');
  });

  it('keeps Latin comparison case-insensitive', () => {
    expect(labels('cairo')).toContain('Cairo Office');
    expect(labels('CAIRO')).toContain('Cairo Office');
  });

  it('matches an option group name', () => {
    expect(labels('التصنيفات')).toEqual(['قطاع: عقارات']);
  });

  it('returns every option for an empty query', () => {
    expect(filterSelectOptions(options, '   ')).toHaveLength(options.length);
  });

  it('does not match an unrelated query', () => {
    expect(labels('zzz')).toEqual([]);
  });

  it('normalises both sides of the comparison, not just the query', () => {
    const stored = normalizeArabicText('محمـــد');
    expect(selectOptionMatches(stored, { value: 'x', label: 'محمد' })).toBe(true);
  });
});
