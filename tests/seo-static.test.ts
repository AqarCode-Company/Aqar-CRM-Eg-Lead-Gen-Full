import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Static SEO guard.
 *
 * The application is an authenticated product, not a marketing site. It must stay out of the
 * index: every app's root layout sets `robots: { index: false, follow: false }`, and the public
 * legal pages are generated separately by `scripts/generate-public-seo.mjs`. This test reads the
 * root layouts from disk, the same way `a11y-static.test.ts` reads every scope, so an eighth app
 * is covered the day it lands and a layout that loses the flag fails here by name.
 */

const APPS_DIR = join(process.cwd(), 'apps');

function appNames(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

describe('the application stays out of the index', () => {
  const apps = appNames();

  it('has app directories to walk', () => {
    expect(apps.length, 'no app directory under apps/').toBeGreaterThan(0);
  });

  it('every root layout sets noindex and a title', () => {
    const missing: string[] = [];
    for (const app of apps) {
      const layout = join(APPS_DIR, app, 'app', 'layout.tsx');
      if (!existsSync(layout)) {
        missing.push(`${app}: no app/layout.tsx`);
        continue;
      }
      const source = readFileSync(layout, 'utf8');
      const lines = source.split('\n');
      // The metadata export: find the `robots` line and confirm it carries noindex.
      const robotsLine = lines.find((line) => /robots:\s*\{/.test(line));
      if (!robotsLine || !robotsLine.includes('index: false') || !robotsLine.includes('follow: false')) {
        missing.push(`${app}: ${relative(process.cwd(), layout)} missing "robots: { index: false, follow: false }"`);
      }
      const titleLine = lines.find((line) => /^\s*title:\s*['"]/.test(line));
      if (!titleLine) {
        missing.push(`${app}: ${relative(process.cwd(), layout)} missing a "title:"`);
      }
    }
    expect(missing, 'add robots: { index: false, follow: false } and a title to every app root layout').toEqual([]);
  });

  it('the public SEO generator writes the legal pages and a robots.txt', () => {
    const generator = readFileSync(join(process.cwd(), 'scripts', 'generate-public-seo.mjs'), 'utf8');
    for (const token of ['noindex', 'robots.txt']) {
      expect(generator, `scripts/generate-public-seo.mjs must reference ${token}`).toContain(token);
    }
  });
});
