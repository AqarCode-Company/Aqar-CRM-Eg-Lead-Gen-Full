import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A route-level error boundary is a page, and a page without a heading is a page a screen reader
 * lands on with nothing to announce and a sighted reader sees as a bare message.
 *
 * The shared `Page` primitive takes the heading, so the rule is one line per app: pass it a title.
 * This pins that line across every application rather than in the one that was reviewed.
 */
const apps = path.resolve(process.cwd(), 'apps');

describe('every route-level error boundary names its page', () => {
  it('passes a title to Page', () => {
    const files = readdirSync(apps, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(apps, entry.name, 'app/error.tsx'))
      .filter((file) => existsSync(file));

    expect(files.length).toBeGreaterThan(0);
    const missing = files
      .filter((file) => !/<Page\s+title=/.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(process.cwd(), file));
    expect(missing).toEqual([]);
  });
});
