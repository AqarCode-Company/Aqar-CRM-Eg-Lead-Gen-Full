import { describe, expect, it } from 'vitest';
import { promptExamples } from './prompt-examples';
import { KIT } from './websitesData';

describe('prompt examples', () => {
  const rows = promptExamples();
  const examples = KIT.prompt_generator?.examples ?? [];

  it('renders one card per shipped file, six export files and six distinct builds', () => {
    expect(examples).toHaveLength(6);
    expect(rows).toHaveLength(6);
    // The export carries a build_key per example built from tool, tier, stack, add-ons, language, prelude,
    // error filter and task hash. Six files are six different builds, so nothing may collapse.
    const keys = examples.map((example) => example.build_key ?? '');
    expect(keys.every((key) => key !== '')).toBe(true);
    expect(new Set(keys).size).toBe(6);
    expect(new Set(rows.map((row) => row.buildKey)).size).toBe(6);
    expect(new Set(rows.map((row) => row.file)).size).toBe(6);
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

  it('keeps the two codex examples apart by their real differences', () => {
    const codex = rows.filter((row) => row.file.includes('codex'));
    expect(codex).toHaveLength(2);
    const [plain, full] = codex;
    if (!plain || !full) throw new Error('expected two codex rows');
    // Same builder and tier, different task, different size and one carries the copywriting add-on.
    expect(plain.builderSlug).toBe(full.builderSlug);
    expect(plain.chars).not.toBe(full.chars);
    expect(plain.task).not.toBe(full.task);
    expect(plain.addonNames).toHaveLength(0);
    expect(full.addonNames).toHaveLength(1);
    expect(full.command).toContain('--addons copywriting');
  });

  it('keeps the gate flag honest rather than assuming it', () => {
    expect(rows.every((row) => typeof row.includesGate === 'boolean')).toBe(true);
    expect(rows.some((row) => row.includesGate)).toBe(true);
  });
});
