import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ar from '../../../i18n/ar.json';
import en from '../../../i18n/en.json';

const DIR = join(process.cwd(), 'src', 'features', 'competitors');

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')
        ? [join(dir, entry.name)]
        : [],
  );

/**
 * The two languages and the direction rules, checked on the module rather than by eye.
 *
 * A key that exists in Arabic and not in English renders the key path to an English user, and a
 * physical margin (`ml-`, `pr-`) breaks in RTL, so both are asserted here instead of being trusted.
 */
describe('competitor module language and direction', () => {
  it('has the same competitor keys in Arabic and English', () => {
    const arKeys = Object.keys((ar as unknown as Record<string, Record<string, string>>).competitors ?? {}).sort();
    const enKeys = Object.keys((en as unknown as Record<string, Record<string, string>>).competitors ?? {}).sort();
    expect(arKeys.length).toBeGreaterThan(100);
    expect(enKeys).toEqual(arKeys);
  });

  it('carries no empty translation', () => {
    const arComp = (ar as unknown as Record<string, Record<string, string>>).competitors ?? {};
    const enComp = (en as unknown as Record<string, Record<string, string>>).competitors ?? {};
    const empty = Object.keys(arComp).filter((key) => !arComp[key]?.trim() || !enComp[key]?.trim());
    expect(empty).toEqual([]);
  });

  it('uses no physical direction utility in the module', () => {
    const offenders: string[] = [];
    for (const file of walk(DIR)) {
      if (file.includes('__tests__')) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\b(ml|mr|pl|pr|left|right|border-l|border-r)-/g)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${file.split('/').slice(-1)[0]}:${line} ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
