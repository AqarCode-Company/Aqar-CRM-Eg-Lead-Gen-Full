import { describe, expect, it } from 'vitest';
import { requireMigrationScope } from '../scripts/migration-scope.mjs';

describe('migration scope guard', () => {
  it('rejects an empty migration scope', () => {
    expect(() => requireMigrationScope([])).toThrow('migration scope matched no up migrations');
  });

  it('accepts a non-empty migration scope', () => {
    expect(() => requireMigrationScope(['0000_initial.sql'])).not.toThrow();
  });
});
