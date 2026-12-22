import { describe, expect, it } from 'vitest';
import { buildersCatalogue, buildersForDiscipline, outOfScopeWithOwners } from './websitesData';

/**
 * The scope lines name the discipline that owns the work by its identifier - "(تخصص database)" - so the
 * owner has to be resolved from that identifier. Matching display names resolved nothing, which is why the
 * owner links never rendered.
 */
describe('scope owner resolution', () => {
  it('resolves the owner from the identifier the line names', () => {
    const lines = outOfScopeWithOwners('discipline:backend');
    const owned = lines.filter((line) => line.ownerId);
    expect(owned.length).toBeGreaterThan(0);
    expect(owned.map((line) => line.ownerId)).toContain('discipline:database');
    expect(owned.map((line) => line.ownerId)).toContain('discipline:frontend');
    expect(owned.map((line) => line.ownerId)).toContain('discipline:devops');
  });

  it('leaves a line with no named owner unlinked', () => {
    for (const line of outOfScopeWithOwners('discipline:backend')) {
      if (line.ownerId) continue;
      expect(line.ownerName).toBeNull();
    }
  });

  it('offers the whole builder catalogue to the prompt, not only the builders with an error here', () => {
    const scoped = buildersForDiscipline('discipline:backend').map((builder) => builder.id);
    const catalogue = buildersCatalogue().map((builder) => builder.id);
    expect(catalogue.length).toBeGreaterThan(0);
    expect(catalogue.some((id) => !scoped.includes(id))).toBe(true);
  });
});
