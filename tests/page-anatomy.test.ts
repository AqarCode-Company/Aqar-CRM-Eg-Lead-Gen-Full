import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The parts of the page anatomy (.agents/skills/frontend-design) that a script can hold. */
const files = readdirSync('apps').flatMap((app) => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : /(?<!\.test)\.tsx$/.test(name) ? [path] : [];
    });
  return walk(join('apps', app, 'features'));
});

const using = (pattern: RegExp) => files.filter((file) => pattern.test(readFileSync(file, 'utf8')));

describe('the page anatomy', () => {
  it('reads the feature screens of every application', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('asks before a step that cannot be undone in the app, not in a browser box', () => {
    expect(using(/window\.(confirm|alert|prompt)\(/)).toEqual([]);
  });

  it('draws summary cards and card titles through the shared kit', () => {
    expect(using(/className="crm-stat[" ]|crm-foundation|section-stack/)).toEqual([]);
  });
});
