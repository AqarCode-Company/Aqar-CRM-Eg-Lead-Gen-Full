import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRepo, lintFile, rawSpacingCount } from '../scripts/check-style-layer.mjs';

/**
 * The style layer guard has to be right about two things: it must refuse the value
 * that would drift, and it must let the token reference through. These tests pin both
 * sides, so the guard cannot be quietly loosened to make a screen pass.
 */
const rules = (file: string, source: string) => lintFile(file, source).map((p: { rule: string }) => p.rule);

describe('the style layer guard', () => {
  it('refuses a hand-picked length in an arbitrary value', () => {
    expect(rules('src/features/x/X.tsx', '<div className="p-[13px]" />')).toContain('raw-arbitrary-value');
    expect(rules('src/features/x/X.tsx', '<div className="text-[11px]" />')).toContain('raw-arbitrary-value');
    expect(rules('src/features/x/X.tsx', '<div className="w-[70vh]" />')).toContain('raw-arbitrary-value');
  });

  it('lets a token reference through', () => {
    expect(rules('src/features/x/X.tsx', '<div className="gap-[var(--space-3)]" />')).toEqual([]);
    expect(rules('src/features/x/X.tsx', '<div className="bg-[color-mix(in_oklab,var(--accent)_20%,transparent)]" />')).toEqual([]);
  });

  it('refuses a colour written as a literal', () => {
    expect(rules('src/features/x/X.tsx', "const tone = '#4ec983';")).toContain('raw-colour');
  });

  it('refuses an inline style, and allows a measured custom property', () => {
    expect(rules('src/features/x/X.tsx', '<div style={{ width: `${pct}%` }} />')).toContain('inline-style');
    expect(rules('src/features/x/X.tsx', "<div style={{ '--meter-value': `${pct}%` }} />")).toEqual([]);
  });

  it('refuses a raw control or table outside the primitives', () => {
    expect(rules('src/features/x/X.tsx', '<input value="" />')).toContain('raw-element');
    expect(rules('src/features/x/X.tsx', '<table><tbody /></table>')).toContain('raw-element');
    // Inside components/ui a raw element is the primitive itself.
    expect(rules('src/components/ui/Whatever.tsx', '<input value="" />')).toEqual([]);
  });

  it('refuses a screen that declares its own column tracks', () => {
    expect(rules('src/features/x/X.tsx', '<div className="grid sm:grid-cols-3" />')).toContain('raw-grid');
    // A layout component may own a grid; a screen may not.
    expect(rules('src/components/layout/Thing.tsx', '<div className="grid sm:grid-cols-3" />')).toEqual([]);
  });

  it('counts the raw spacing a screen still writes, and ignores the token form', () => {
    expect(rawSpacingCount('<div className="p-4 gap-2 space-y-3" />')).toBe(3);
    expect(rawSpacingCount('<div className="p-[var(--space-4)] gap-[var(--space-2)]" />')).toBe(0);
  });

  it('keeps the proof page free of styling', () => {
    // /style exists to prove a new screen inherits the look. The moment it writes a class
    // of its own it proves nothing, so this is a test rather than a convention.
    const source = readFileSync('src/features/style/StyleGuideView.tsx', 'utf8');
    // Comments are not styling, and the page's own doc comment names the word.
    const page = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(page).not.toMatch(/className/);
    expect(page).not.toMatch(/style=\{\{/);
  });

  it('leaves the repository itself clean', () => {
    const { problems, ratchet } = checkRepo();
    expect(problems).toEqual([]);
    expect(ratchet).toEqual([]);
  });
});
