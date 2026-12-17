import { describe, expect, it } from 'vitest';
import { buildKeysetCursorPredicate } from './db.js';

describe('PostgreSQL keyset cursor predicate', () => {
  it('keeps the requested primary direction and descending id tie-breaker', () => {
    expect(
      buildKeysetCursorPredicate(
        [{ field: 'updated_at', direction: 'asc', valueParam: 2, isNull: false }],
        3,
      ),
    ).toBe('((t.updated_at > $2 OR t.updated_at IS NULL) OR (t.updated_at IS NOT DISTINCT FROM $2 AND t.id < $3))');
  });

  it('supports multiple sort fields with mixed directions', () => {
    expect(
      buildKeysetCursorPredicate(
        [
          { field: 'updated_at', direction: 'desc', valueParam: 2, isNull: false },
          { field: 'name_en', direction: 'asc', valueParam: 3, isNull: false },
        ],
        4,
      ),
    ).toBe(
      '((t.updated_at < $2) OR (t.updated_at IS NOT DISTINCT FROM $2 AND (t.name_en > $3 OR t.name_en IS NULL)) OR (t.updated_at IS NOT DISTINCT FROM $2 AND t.name_en IS NOT DISTINCT FROM $3 AND t.id < $4))',
    );
  });

  it('preserves PostgreSQL null ordering for ascending and descending fields', () => {
    expect(
      buildKeysetCursorPredicate(
        [
          { field: 'name_en', direction: 'asc', valueParam: 2, isNull: true },
          { field: 'updated_at', direction: 'desc', valueParam: 3, isNull: true },
        ],
        4,
      ),
    ).toBe(
      '((false) OR (t.name_en IS NOT DISTINCT FROM $2 AND t.updated_at IS NOT NULL) OR (t.name_en IS NOT DISTINCT FROM $2 AND t.updated_at IS NOT DISTINCT FROM $3 AND t.id < $4))',
    );
  });

  it('supports id-only pagination when no explicit order fields are supplied', () => {
    expect(buildKeysetCursorPredicate([], 2)).toBe('(t.id < $2)');
  });
});
