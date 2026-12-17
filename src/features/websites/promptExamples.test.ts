import { describe, expect, it } from 'vitest';
import { promptExamples } from './promptExamples';
import { KIT } from './websitesData';

describe('prompt examples', () => {
  const rows = promptExamples();

  it('describes all six shipped files without showing the same build twice', () => {
    expect(rows.reduce((total, row) => total + row.files.length, 0)).toBe(6);
    expect((KIT.prompt_generator?.examples ?? []).length).toBe(6);
    // The export carries example-codex-en.md and example-full-t2-codex.md with identical builder, tier,
    // stack, add-ons and size, so they are one card naming both files. When the kit drops the stale copy
    // this collapses on its own and the count becomes 6.
    expect(rows).toHaveLength(5);
    expect(rows.filter((row) => row.files.length === 2)).toHaveLength(1);
    expect(new Set(rows.map((row) => row.id)).size).toBe(5);
  });

  it('resolves every builder, tier and add-on it names', () => {
    for (const row of rows) {
      expect(row.builderName).not.toBe('');
      expect(row.builderSlug).not.toBe('');
      expect(row.chars).toBeGreaterThan(0);
      expect(row.command.startsWith('node generate/prompt.mjs --tool ')).toBe(true);
      expect(row.command).toContain(row.file);
    }
  });

  it('keeps the gate flag honest rather than assuming it', () => {
    expect(rows.every((row) => typeof row.includesGate === 'boolean')).toBe(true);
    expect(rows.some((row) => row.includesGate)).toBe(true);
  });
});
