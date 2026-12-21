import { describe, expect, it } from 'vitest';
import { KIT, allErrors, errorCountByDiscipline, errorsForDiscipline } from './websitesData';

/**
 * The rail, the per-discipline view and the error library are three readers of one file. A count the
 * owner can add up and find wrong is worse than no count, so they are pinned to the file's own index
 * (error_libraries.by_discipline) rather than to anything this app computes on its own.
 */
describe('websites error counts', () => {
  const index = KIT.error_libraries.by_discipline;

  it('counts every discipline from the export index, not from the builders', () => {
    const counts = errorCountByDiscipline();
    for (const entry of index) {
      expect(counts[entry.discipline_id]).toBe(entry.total);
      expect(entry.total).toBe(entry.errors.length);
      expect(entry.total).toBe(entry.builder_count + entry.native_count);
    }
  });

  it('shows exactly as many errors as the rail promises for that discipline', () => {
    const counts = errorCountByDiscipline();
    for (const entry of index) {
      expect(errorsForDiscipline(entry.discipline_id)).toHaveLength(counts[entry.discipline_id] ?? 0);
    }
  });

  it('never files an error under a discipline it does not belong to', () => {
    for (const entry of index) {
      for (const error of errorsForDiscipline(entry.discipline_id)) {
        expect(error.disciplineId).toBe(entry.discipline_id);
      }
    }
  });

  it('holds the numbers the export states, so a change in the file is visible here', () => {
    expect(errorCountByDiscipline()).toEqual({
      'discipline:devops': 30,
      'discipline:database': 5,
      'discipline:backend': 3,
      'discipline:frontend': 9,
      'discipline:testing': 2,
    });
    expect(allErrors()).toHaveLength(49);
    expect(allErrors().filter((error) => error.origin === 'builder')).toHaveLength(42);
    expect(allErrors().filter((error) => error.origin === 'discipline')).toHaveLength(7);
  });

  it('gives a discipline-level error no builder, so no tool claims it', () => {
    const frontendOnly = errorsForDiscipline('discipline:frontend').filter((error) => error.origin === 'discipline');
    expect(frontendOnly).toHaveLength(7);
    for (const error of frontendOnly) expect(error.builderId).toBe('');
  });
});
