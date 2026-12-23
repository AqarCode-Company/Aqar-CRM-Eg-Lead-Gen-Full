import { describe, expect, it } from 'vitest';
import { assertSeedIdsResolve, qualifiedSeedId, seedPrefix, type SeedState } from '../scripts/seedIds';

const migrated = (prefix: string): SeedState => ({
  workspaceId: 'ws',
  prefix,
  applied: ['0039_tenant_seed_ids'],
  migrated: true,
});

const unmigrated: SeedState = { workspaceId: 'ws', prefix: '', applied: [], migrated: false };

describe('seed id guard for the one-off loaders', () => {
  it('lets a migrated workspace take qualified ids', () => {
    expect(() => assertSeedIdsResolve(migrated('ws_'), ['ws_ctr_eg', 'ws_sec_hotels'])).not.toThrow();
  });

  it('refuses a bare id once the workspace is on 0039', () => {
    expect(() => assertSeedIdsResolve(migrated('ws_'), ['ws_ctr_eg', 'sec_hotels'])).toThrow(
      /refusing to write sec_hotels/,
    );
  });

  it('refuses a migrated workspace that has no country row to take a prefix from', () => {
    expect(() => assertSeedIdsResolve(migrated(''), ['ctr_eg'])).toThrow(/no country row/);
  });

  it('still runs against a database that predates 0039, where bare ids are what it holds', () => {
    expect(() => assertSeedIdsResolve(unmigrated, ['ctr_eg', 'sec_hotels'])).not.toThrow();
  });

  it('derives the prefix from the country id, and leaves a bare country alone', () => {
    expect(seedPrefix('ws_ctr_eg')).toBe('ws_');
    expect(seedPrefix('ctr_eg')).toBe('');
    expect(seedPrefix(null)).toBe('');
    expect(qualifiedSeedId('ws_', 'sec_hotels')).toBe('ws_sec_hotels');
  });
});
