import { describe, expect, it } from 'vitest';
import { buildContactsCursorPredicate, contactSearchExpression } from './db.js';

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

describe('contacts keyset cursor predicate', () => {
  it('uses the sort value and id as a stable ascending tie-breaker', () => {
    expect(buildContactsCursorPredicate('c.full_name', 'asc', 3, 4, 'A')).toContain('c.full_name > $3');
    expect(buildContactsCursorPredicate('c.full_name', 'asc', 3, 4, 'A')).toContain('c.id > $4');
  });

  it('keeps null sort values at the end for both sort directions', () => {
    expect(buildContactsCursorPredicate('c.updated_at', 'asc', 3, 4, null))
      .toBe('(c.updated_at is null and c.id > $4)');
    expect(buildContactsCursorPredicate('c.updated_at', 'desc', 3, 4, null))
      .toBe('(c.updated_at is null and c.id < $4)');
  });

  it('rejects SQL expressions outside the server-owned sort allow-list', () => {
    expect(() => buildContactsCursorPredicate('c.id; drop table crm.contacts', 'asc', 3, 4, 'x'))
      .toThrow('Unsupported contacts cursor sort column.');
  });
});
