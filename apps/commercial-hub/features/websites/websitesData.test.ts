import { describe, expect, it } from 'vitest';
import { KIT, allErrors, builderName, buildersCatalogue, buildersForDiscipline, disciplineList, disciplineName, errorCountByDiscipline, errorsForDiscipline } from './websitesData';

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


describe('website catalogue locale labels', () => {
  it('uses English names in English selectors and Arabic names in Arabic selectors', () => {
    expect(disciplineList('en')).toEqual(KIT.disciplines.map((entry) => ({ id: entry.id, name: entry.name_en ?? entry.name_ar ?? entry.id })));
    expect(disciplineList('ar')).toEqual(KIT.disciplines.map((entry) => ({ id: entry.id, name: entry.name_ar ?? entry.name_en ?? entry.id })));
    expect(buildersCatalogue('en')).toEqual(KIT.builders.map((entry) => ({ id: entry.id, name: entry.name })));
    expect(buildersCatalogue('ar')).toEqual(KIT.builders.map((entry) => ({ id: entry.id, name: entry.name_ar ?? entry.name })));
  });

  it('uses locale-aware names for discipline error filters and owner labels', () => {
    const discipline = KIT.disciplines.find((entry) => entry.name_en);
    const builder = KIT.builders.find((entry) => entry.name_ar && entry.name);
    expect(discipline).toBeDefined();
    expect(builder).toBeDefined();
    expect(disciplineName(discipline!.id, 'en')).toBe(discipline!.name_en ?? discipline!.name_ar);
    expect(builderName(builder!.id, 'en')).toBe(builder!.name);
    expect(buildersForDiscipline('discipline:backend', 'en')).toEqual(
      buildersForDiscipline('discipline:backend').map(({ id }) => ({ id, name: KIT.builders.find((entry) => entry.id === id)!.name })),
    );
  });
});

/**
 * The locale switch and the fallback chain are two different promises. The first: a reader asking for
 * Arabic gets the Arabic the export carries, not the English. The second: an identifier the export
 * does not carry is still a usable label, and a missing identifier is a dash rather than an empty cell.
 */
describe('website catalogue name fallbacks', () => {
  it('keeps Arabic and English apart, entry by entry', () => {
    for (const entry of KIT.disciplines) {
      if (!entry.name_ar || !entry.name_en) continue;
      expect(disciplineName(entry.id, 'ar')).toBe(entry.name_ar);
      expect(disciplineName(entry.id, 'en')).toBe(entry.name_en);
    }
    expect(disciplineList('ar').map(({ name }) => name)).not.toEqual(disciplineList('en').map(({ name }) => name));
    expect(buildersCatalogue('ar').map(({ name }) => name)).not.toEqual(buildersCatalogue('en').map(({ name }) => name));
  });

  it('falls back to the identifier when the export does not carry the entry', () => {
    expect(disciplineName('discipline:not-in-the-export')).toBe('discipline:not-in-the-export');
    expect(disciplineName('discipline:not-in-the-export', 'en')).toBe('discipline:not-in-the-export');
    expect(builderName('builder:not-in-the-export')).toBe('builder:not-in-the-export');
    expect(builderName('builder:not-in-the-export', 'en')).toBe('builder:not-in-the-export');
  });

  it('shows a dash rather than an empty label when there is no identifier at all', () => {
    expect(disciplineName(null)).toBe('—');
    expect(disciplineName(undefined, 'en')).toBe('—');
    expect(builderName(null)).toBe('—');
    expect(builderName(undefined, 'en')).toBe('—');
  });
});
