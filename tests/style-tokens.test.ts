import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The stylesheets name tokens, and a token that is not defined does not fail the build: the
 * declaration is simply invalid at computed-value time, so the rule silently does nothing and the
 * layered default it was meant to override is what the browser applies.
 *
 * That is how `venture-studio`'s runtime buttons lost their focus ring: `outline: ... solid
 * var(--focus-ring)` named a token no file defines, while the shared base uses `--ring`. Nothing
 * caught it, because nothing read the names against the definitions.
 *
 * The second case pins a decision rather than a name: the document's minimum block size is the
 * dynamic viewport. `100vh` is taller than the visible area while mobile browser chrome is
 * expanded, which makes the body scroll past the shell on a short page.
 */
const root = process.cwd();
const tokensFile = path.join(root, 'packages/design-tokens/tokens.css');
const sharedStyles = ['base.css', 'primitives.css', 'app-base.css']
  .map((name) => path.join(root, 'packages/ui/src/styles', name));

function appStyles(): string[] {
  const apps = path.join(root, 'apps');
  if (!existsSync(apps)) return [];
  return readdirSync(apps, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(apps, entry.name, 'app/globals.css'))
    .filter((file) => existsSync(file));
}

/**
 * Custom properties a component sets on the element it renders, so they are inputs to a rule rather
 * than tokens a stylesheet can define. `Meter` writes `--meter-value` and the table header writes
 * `--table-head-actual` from the measured row height.
 */
const RUNTIME_PROPERTIES = new Set(['--meter-value', '--table-head-actual']);

function definitions(css: string): Set<string> {
  return new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((match) => match[1]));
}

describe('the stylesheets only name tokens that exist', () => {
  it('defines every token the shared styles and the app stylesheets reference', () => {
    const files = [tokensFile, ...sharedStyles, ...appStyles()];
    const defined = new Set(files.flatMap((file) => [...definitions(readFileSync(file, 'utf8'))]));
    const missing: string[] = [];
    for (const file of [...sharedStyles, ...appStyles()]) {
      const css = readFileSync(file, 'utf8');
      for (const match of css.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)) {
        if (!defined.has(match[1]) && !RUNTIME_PROPERTIES.has(match[1])) {
          missing.push(`${path.relative(root, file)}  ${match[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('keeps the document minimum on the dynamic viewport', () => {
    expect(readFileSync(tokensFile, 'utf8')).toMatch(/--min-viewport:\s*100dvh/);
  });
});
