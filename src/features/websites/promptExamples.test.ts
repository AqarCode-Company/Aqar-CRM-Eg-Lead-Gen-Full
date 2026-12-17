import { describe, expect, it } from 'vitest';
import { promptExamples } from './promptExamples';
import { KIT } from './websitesData';

describe('prompt examples', () => {
  const rows = promptExamples();

  it('describes all six shipped examples', () => {
    expect(rows).toHaveLength(6);
    expect(rows).toHaveLength((KIT.prompt_generator?.examples ?? []).length);
    expect(new Set(rows.map((row) => row.id)).size).toBe(6);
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
