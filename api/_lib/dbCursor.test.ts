import { describe, expect, it } from 'vitest';
import { buildKeysetCursorPredicate } from './db';

describe('PostgreSQL keyset cursor predicate', () => {
  it('uses ASC for the primary key and DESC for the stable id tie-breaker', () => {
    expect(buildKeysetCursorPredicate('updated_at', 'asc', 2, 3)).toBe(
      '(t.updated_at > $2 OR (t.updated_at = $2 AND t.id < $3))',
    );
  });

  it('uses DESC for both the primary key and id tie-breaker', () => {
    expect(buildKeysetCursorPredicate('updated_at', 'desc', 2, 3)).toBe(
      '(t.updated_at < $2 OR (t.updated_at = $2 AND t.id < $3))',
    );
  });

  it('uses the same mixed-direction rule for non-date sort columns', () => {
    expect(buildKeysetCursorPredicate('name_en', 'asc', 4, 5)).toBe(
      '(t.name_en > $4 OR (t.name_en = $4 AND t.id < $5))',
    );
  });
});
