import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The active tab's badge paints `--accent-text-strong` on a 20% tint, and the tint ingredient is the
 * accent, not the primary.
 *
 * Light-mode `--primary` became the darker `--accent-text` so that white text on a primary button
 * passes WCAG AA; the badge's text token was measured against the accent tint, so tinting with the
 * darker primary lowers the ratio under it. This pins the pairing rather than the ratio: the number
 * lives in the token comment, the ingredient is what a stylesheet can get wrong.
 */
describe('the active tab badge keeps the tint its text was measured on', () => {
  it('tints with the accent, not with the primary', () => {
    const source = readFileSync(path.resolve(process.cwd(), 'packages/ui/src/TabNav.tsx'), 'utf8');
    const tinted = [...source.matchAll(/color-mix\(in_oklab,var\((--[a-z-]+)\)_20%,transparent\)/g)]
      .map((match) => match[1]);
    expect(tinted).toContain('--accent');
    expect(tinted).not.toContain('--primary');
  });
});
