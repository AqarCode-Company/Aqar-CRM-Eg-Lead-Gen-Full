import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every app keeps its workspace loading boundary inside the authenticated shell.
 *
 * `app/loading.tsx` is above `(app)/layout.tsx`, so its fallback is what a workspace route shows
 * while its server component resolves: a bare page with no sidebar, header or footer, which then
 * gets replaced by the frame. The fix is a second boundary under the shell layout. A file that
 * goes missing silently restores the flash, and no rendered test would catch it on a route the
 * suite does not visit, so this reads the seven files from disk.
 *
 * It fails on the tree before the fix because the file did not exist in any app.
 */
const APPS = [
  'commercial-hub',
  'crm-sales',
  'delivery-success',
  'growth-operations',
  'market-research',
  'solution-studio',
  'venture-studio',
];

const boundary = (app: string) => join(process.cwd(), 'apps', app, 'app', '(app)', 'loading.tsx');

describe('the workspace loading boundary', () => {
  it.each(APPS)('%s keeps a loading boundary inside (app)', (app) => {
    expect(existsSync(boundary(app))).toBe(true);
  });

  it.each(APPS)('%s paints no second main landmark and no header', (app) => {
    // The comments in these files say what they do not render, in words that include the tags
    // themselves. Stripping them keeps the guard about the code and stops it punishing the
    // explanation - the boundary's own doc comment would otherwise fail its own test.
    const source = readFileSync(boundary(app), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');

    expect(source).not.toMatch(/<main[\s>]/);
    expect(source).not.toMatch(/<header[\s>]/);
    expect(source).not.toMatch(/<Page[\s>]/);
  });

  it.each(APPS)('%s draws the shared skeleton, not a spinner', (app) => {
    const source = readFileSync(boundary(app), 'utf8');

    expect(source).toContain("from '@aqar/ui/primitives'");
    expect(source).toContain('<LoadingState');
    expect(source).toContain("'use client'");
  });
});
