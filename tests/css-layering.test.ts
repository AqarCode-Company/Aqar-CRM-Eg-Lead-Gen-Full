/**
 * No unlayered layout declaration may override a utility.
 *
 * An unlayered CSS rule beats every `@layer` rule, whatever the specificity. That is how the
 * record card stack kept painting under the table on /companies at 1440: the frame rule
 * `:has(.crm-table-workspace) { display: flex }` sat at the top level while the `lg:hidden` that
 * was meant to hide the stack sat in `@layer utilities`, so the hiding utility lost.
 *
 * A rule that sets layout must live in a layer, so a utility can still win against it. When this
 * test fails, move the named rule into `@layer components` (or the layer its file uses) - do not
 * add the property to a list here, and do not raise the utility's specificity instead.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLE_DIR = join(process.cwd(), 'packages/ui/src/styles');

/** The properties that let one rule lay a box out over the utility that was meant to win. */
const LAYOUT_PROPERTIES = new Set(['display', 'position', 'inset', 'z-index', 'overflow', 'block-size', 'inline-size']);

interface Violation {
  file: string;
  selector: string;
  properties: string[];
}

interface Rule {
  selector: string;
  layered: boolean;
  printOnly: boolean;
  properties: string[];
}

/**
 * Reads one stylesheet into its rules, tracking whether each rule sits inside an at-rule block.
 *
 * The files are written one declaration per line and one selector per line, so a line walk is
 * exact here: a line ending in `{` opens a block, a line that is `}` closes one, and everything
 * else inside a rule is a declaration. At-rules count as layers only when they are `@layer`;
 * `@media` and `@supports` pass the layer state through untouched.
 */
function readRules(file: string): Rule[] {
  const rules: Rule[] = [];
  const stack: Array<{ at: boolean; layer: boolean; selector: string }> = [];
  let pending: string[] = [];

  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('/*') || line.startsWith('*')) continue;

    if (line.endsWith('{')) {
      const head = line.slice(0, -1).trim();
      const at = head.startsWith('@');
      stack.push({ at, layer: at && /^@layer\b/.test(head), selector: head });
      pending = [];
      continue;
    }
    if (line.startsWith('}')) {
      stack.pop();
      pending = [];
      continue;
    }

    const top = stack[stack.length - 1];
    if (!top) continue;
    if (top.at) {
      // A nested rule inside @media/@supports: its selector is the head we just pushed.
      continue;
    }
    const declaration = /^([a-z-]+)\s*:/.exec(line);
    if (declaration) {
      const current = rules[rules.length - 1];
      if (current && current.selector === top.selector) current.properties.push(declaration[1]);
      else {
        const layered = stack.some((entry) => entry.layer);
        rules.push({
          selector: top.selector,
          layered,
          printOnly: stack.some((entry) => entry.at && /^@media\s+print\b/.test(entry.selector)),
          properties: [declaration[1]],
        });
      }
    } else {
      pending.push(line);
    }
  }
  return rules;
}

function allRules(): Array<Rule & { file: string }> {
  const out: Array<Rule & { file: string }> = [];
  for (const name of readdirSync(STYLE_DIR).filter((entry) => entry.endsWith('.css'))) {
    for (const rule of readRules(join(STYLE_DIR, name))) out.push({ ...rule, file: name });
  }
  return out;
}

describe('no unlayered layout declaration may override a utility', () => {
  it('keeps every rule that targets the table workspace inside a layer', () => {
    const offenders = allRules()
      .filter((rule) => rule.selector.includes(':has(.crm-table-workspace)') && !rule.layered)
      .map((rule) => `${rule.file}: ${rule.selector}`);
    expect(offenders, 'move these rules into @layer components so a hiding utility can win').toEqual([]);
  });

  it('adds no new unlayered layout rule to any stylesheet', () => {
    // Screen layout rules already present when this guard was introduced. Print-only layout is
    // separately listed because its !important declarations intentionally replace the app shell
    // when producing a proposal; it is not part of the screen cascade this guard protects.
    // Any new screen rule still fails here and must move into a layer.
    const KNOWN_UNLAYERED_LAYOUT = [
      'primitives.css: .card-label sets display',
      'primitives.css: .crm-form-rows, .crm-fact-list sets display',
      'primitives.css: .crm-form-rows > [data-field-label] sets display',
      'primitives.css: .crm-fact-row sets display',
      'primitives.css: .crm-launcher sets inline-size, block-size',
      'primitives.css: .crm-cell-line sets display, overflow',
      'primitives.css: .crm-segment-scroll sets inline-size, inline-size',
      'primitives.css: .crm-segment-scroll > * sets inline-size, block-size',
      'primitives.css: .crm-shell sets display, block-size',
      'primitives.css: .crm-shell-content sets display',
      'primitives.css: .crm-skip-link sets display',
      'primitives.css: .crm-shell-scroll sets overflow',
      'base.css: .crm-scroll-content sets overflow',
      'base.css: .crm-scroll-content :has(.proposal-paper) sets display',
      'base.css: .crm-scroll-content :not(.proposal-paper, .proposal-paper *, :has(.proposal-paper)) sets display',
      'base.css: .proposal-paper sets position',
    ];

    const found: string[] = [];
    for (const rule of allRules()) {
      // Print-only layout must stay unlayered so its !important rules can suppress the app shell.
      if (rule.layered || rule.printOnly) continue;
      const layout = rule.properties.filter((property) => LAYOUT_PROPERTIES.has(property));
      if (layout.length > 0) found.push(`${rule.file}: ${rule.selector} sets ${layout.join(', ')}`);
    }

    const added = found.filter((entry) => !KNOWN_UNLAYERED_LAYOUT.includes(entry));
    const gone = KNOWN_UNLAYERED_LAYOUT.filter((entry) => !found.includes(entry));
    expect(added, 'move each new rule into a layer so a utility can still win against it').toEqual([]);
    expect(gone, 'these were layered or removed - delete them from the baseline above').toEqual([]);
  });
});
