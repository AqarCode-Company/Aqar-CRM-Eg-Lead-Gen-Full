import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildBaseline, checkRepo, lintFile, rawSpacingCount } from '../scripts/check-style-layer.mjs';

/**
 * The style layer guard has to be right about two things: it must refuse the value
 * that would drift, and it must let the token reference through. These tests pin both
 * sides, so the guard cannot be quietly loosened to make a screen pass.
 */
const rules = (file: string, source: string) => lintFile(file, source).map((p: { rule: string }) => p.rule);

describe('baseline metadata', () => {
  it('preserves the debt ledger when measurements are regenerated', () => {
    const debt = {
      'off-scale-spacing': {
        count: 186,
        why: 'screens are moving onto shared primitives',
        until: 'the screen no longer writes its own spacing',
      },
    };
    const result = buildBaseline(
      { _note: 'measured', _debt: debt, 'src/old.tsx': 9 },
      { 'src/new.tsx': 3 },
      { 'src/new.tsx': { 'raw-radius': 1 } },
    );

    expect(result._note).toBe('measured');
    expect(result._debt).toEqual(debt);
    expect(result['src/old.tsx']).toBeUndefined();
    expect(result['src/new.tsx']).toBe(3);
    expect(result.hard).toEqual({ 'src/new.tsx': { 'raw-radius': 1 } });
  });
});

describe('the token scale in a screen', () => {
  const screen = 'apps/venture-studio/features/ideas/IdeasView.tsx';

  it('refuses a spacing step with no token behind it, and allows the scale', () => {
    expect(rules(screen, '<div className="p-5" />')).toContain('off-scale-spacing');
    expect(rules(screen, '<div className="mt-9 gap-7" />')).toContain('off-scale-spacing');
    // The scale is 1,2,3,4,6,8 plus 0 and px, and a token reference is always a token.
    expect(rules(screen, '<div className="p-4 gap-6 mt-0" />')).toEqual([]);
    expect(rules(screen, '<div className="p-[var(--space-4)]" />')).toEqual([]);
  });

  it('refuses a radius that is not a token, and allows the token form', () => {
    expect(rules(screen, '<div className="rounded-lg" />')).toContain('raw-radius');
    expect(rules(screen, '<div className="rounded" />')).toContain('raw-radius');
    expect(rules(screen, '<div className="rounded-[var(--radius-card)]" />')).toEqual([]);
  });

  it('refuses a literal border width', () => {
    expect(rules(screen, '<div className="border-2" />')).toContain('raw-border');
    expect(rules(screen, '<div className="border-t-4" />')).toContain('raw-border');
  });

  it('refuses a Tailwind palette colour, and allows the token form', () => {
    expect(rules(screen, '<div className="bg-gray-100 text-white" />')).toContain('raw-palette');
    expect(rules(screen, '<div className="border-slate-200" />')).toContain('raw-palette');
    expect(rules(screen, '<div className="bg-[var(--surface)] text-[var(--foreground)]" />')).toEqual([]);
  });

  it('leaves the primitives alone, because that is where those classes are written', () => {
    expect(rules('packages/ui/src/Primitives.tsx', '<div className="rounded-lg p-5 bg-gray-100 border-2" />')).toEqual([]);
  });

  it('refuses a screen that paints a shell region itself', () => {
    expect(rules(screen, '<header className="crm-shell-header" />')).toContain('shell-region');
    expect(rules(screen, '<nav aria-label="x" />')).toContain('shell-region');
    expect(rules(screen, '<footer />')).toContain('shell-region');
    // The printed proposal paints its own paper, which is the one documented exception.
    expect(rules('src/features/websites/ProposalSheet.tsx', '<footer className="crm-shell-footer" />')).toEqual([]);
  });
});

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

  it('fails when a scope matches no files', () => {
    // A guard that matches nothing is worse than no guard: the gate stays green and protects
    // nothing. The scope list is what every rule reads, so an empty one has to be loud, by name.
    const root = mkdtempSync(join(tmpdir(), 'style-layer-scope-'));
    const write = (rel: string, body = '') => {
      mkdirSync(join(root, rel, '..'), { recursive: true });
      writeFileSync(join(root, rel), body);
    };
    write('packages/design-tokens/tokens.css');
    write('src/App.tsx', 'export const App = () => null;\n');
    write('packages/ui/src/Thing.tsx', 'export const Thing = () => null;\n');

    // No apps/ directory at all: the app scope matches nothing and says so.
    const missing = checkRepo(root).problems.filter((p: { rule: string }) => p.rule === 'empty-scope');
    expect(missing).toHaveLength(1);
    expect(missing[0].message).toContain('the extracted apps under apps/');

    // An app directory with neither app/ nor features/ is the same failure, named for the app scope.
    mkdirSync(join(root, 'apps', 'empty-one'), { recursive: true });
    expect(checkRepo(root).problems.map((p: { rule: string }) => p.rule)).toContain('empty-scope');

    // With one real app file, the app scope is satisfied and no empty-scope problem is left.
    write('apps/empty-one/app/page.tsx', 'export default function Page() { return null; }\n');
    const rules = checkRepo(root).problems.map((p: { rule: string }) => p.rule);
    expect(rules).not.toContain('empty-scope');
  });

  it('leaves the repository itself clean', () => {
    const { problems, ratchet } = checkRepo();
    expect(problems).toEqual([]);
    expect(ratchet).toEqual([]);
  });

  it('refuses a font family, a size or a leading that skips the scale', () => {
    expect(rules('src/features/x/X.tsx', '<div className="font-sans" />')).toContain('raw-font-family');
    expect(rules('src/features/x/X.tsx', '<div className="font-serif" />')).toContain('raw-font-family');
    expect(rules('src/features/x/X.tsx', '<div className="text-4xl" />')).toContain('off-scale-size');
    expect(rules('src/features/x/X.tsx', '<div className="font-light" />')).toContain('off-scale-weight');
    expect(rules('src/features/x/X.tsx', '<div className="leading-none" />')).toEqual([]);
    expect(rules('src/features/x/X.tsx', '<div className="text-2xl font-semibold leading-relaxed" />')).toEqual([]);
    // font-mono reads --font-code, which is Plex Mono with an Arabic fallback in it.
    expect(rules('src/features/x/X.tsx', '<div className="font-mono" />')).toEqual([]);
  });

  it('refuses a fixed rem leading in a screen or a shared control', () => {
    expect(rules('src/features/x/X.tsx', '<div className="text-sm leading-6" />')).toContain('raw-leading');
    expect(rules('src/components/ui/Thing.tsx', '<div className="text-sm leading-6" />')).toContain('raw-leading');
    // The shell's own class strings move with PR #92; base.css remaps what is left there.
    expect(rules('src/components/layout/Thing.tsx', '<div className="text-sm leading-6" />')).toEqual([]);
  });

  it('refuses a hand-picked leading or tracking, and lets the token through', () => {
    expect(rules('src/features/x/X.tsx', '<div className="leading-[1.2]" />')).toContain('raw-type');
    expect(rules('src/features/x/X.tsx', '<div className="tracking-[0.1em]" />')).toContain('raw-type');
    expect(rules('src/features/x/X.tsx', '<div className="tracking-[var(--tracking-caps)]" />')).toEqual([]);
  });

  it('refuses a type declaration that does not read a token', () => {
    expect(rules('src/styles/base.css', 'h1 { font-family: Inter, sans-serif; }')).toContain('raw-type');
    expect(rules('src/styles/base.css', 'h1 { letter-spacing: 0.02em; }')).toContain('raw-type');
    expect(rules('src/styles/base.css', 'h1 { font-family: var(--font-latin); }')).toEqual([]);
    expect(rules('src/styles/base.css', 'h1 { letter-spacing: 0; }')).toEqual([]);
  });

  it('refuses a date or a number formatted in a locale that does not pin Latin digits', () => {
    const file = 'src/features/x/X.tsx';
    expect(rules(file, "new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB').format(d)")).toContain('locale-digits');
    expect(rules(file, "new Intl.NumberFormat('ar-EG').format(n)")).toContain('locale-digits');
    expect(rules(file, 'value.toLocaleString()')).toContain('locale-digits');
    expect(rules(file, "new Intl.DateTimeFormat('ar-EG-u-nu-latn').format(d)")).toEqual([]);
    expect(rules(file, "new Intl.NumberFormat('en-GB').format(n)")).toEqual([]);
    // A Collator compares text; it never renders a digit.
    expect(rules(file, "new Intl.Collator(locale === 'ar' ? 'ar' : 'en')")).toEqual([]);
  });
});
