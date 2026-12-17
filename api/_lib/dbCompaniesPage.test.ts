import { describe, expect, it } from 'vitest';
import { buildCompanyCursorPredicate, companySearchExpression } from './db.js';

describe('companies server-side search expression', () => {
  it('searches identity, contact, website, property, and localized reference data', () => {
    const expression = companySearchExpression();
    expect(expression).toContain('c.name_ar');
    expect(expression).toContain('c.search_text');
    expect(expression).toContain('c.phone_e164');
    expect(expression).toContain('c.website');
    expect(expression).toContain('sector.name_ar');
    expect(expression).toContain('crm.tags');
    expect(expression).toContain('country.name_en');
  });

  it('normalizes Arabic letter variants, Arabic digits, diacritics and tatweel', () => {
    const expression = companySearchExpression();
    expect(expression).toContain('translate(');
    expect(expression).toContain('أإآٱىة');
    expect(expression).toContain('[َ-ّْٰۖ-ۭـ]');
  });
});

describe('companies keyset cursor predicate', () => {
  it('uses the sort value plus ID as a stable tie-breaker', () => {
    const expression = buildCompanyCursorPredicate("coalesce(c.name_ar, c.name_en, '')", 'asc', 2, 3, 'Alpha');
    expect(expression).toContain("coalesce(c.name_ar, c.name_en, '') > $2");
    expect(expression).toContain('c.id > $3');
  });

  it('keeps null sort values last for ascending and descending order', () => {
    expect(buildCompanyCursorPredicate('c.last_contact_at', 'asc', 2, 3, null))
      .toBe('(c.last_contact_at is null and c.id > $3)');
    expect(buildCompanyCursorPredicate('c.last_contact_at', 'desc', 2, 3, null))
      .toBe('(c.last_contact_at is null and c.id < $3)');
  });

  it('rejects expressions outside the server-owned sort allow-list', () => {
    expect(() => buildCompanyCursorPredicate('c.id; drop table crm.companies', 'asc', 2, 3, 'x'))
      .toThrow('Unsupported companies cursor sort column.');
  });
});
