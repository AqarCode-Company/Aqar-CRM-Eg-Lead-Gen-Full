import { describe, expect, it } from 'vitest';
import { contactSearchExpression } from './db';

describe('contacts server-side search expression', () => {
  it('searches contact identity and joined company names', () => {
    const expression = contactSearchExpression();
    expect(expression).toContain('c.full_name');
    expect(expression).toContain('c.phone_e164');
    expect(expression).toContain('company.name_ar');
    expect(expression).toContain('company.name_en');
  });

  it('normalizes Arabic letters, Arabic-Indic digits, diacritics and tatweel', () => {
    const expression = contactSearchExpression();
    expect(expression).toContain('translate(');
    expect(expression).toContain('أإآٱىة');
    expect(expression).toContain('[َ-ّْٰۖ-ۭـ]');
  });
});
