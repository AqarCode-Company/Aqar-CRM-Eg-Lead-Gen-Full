/**
 * JSX-aware audit of every button in the app: which are icon-only (no readable text of their own),
 * and of those, which carry no accessible name or tooltip.
 *
 * It parses each .tsx with @babel/parser rather than a regex, so an attribute like onClick={() => …}
 * cannot fool it. (The TypeScript package in this tree is the native build and exposes no compiler
 * API, so the parser is loaded from a scratch install outside the repo.)
 *
 * A button counts as icon-only when its children render no letters at all: an element child (an
 * icon component, an svg) and no text. `title` matters because the shared Button wraps itself in the
 * app's Tooltip when it is given one.
 *
 *   node scripts/audit-icon-buttons.mjs [--json]
 *
 * Exit code 1 when an icon-only button is missing a label, so it can gate a build later.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';

/**
 * The parser is a devDependency, not a runtime one: the app never imports it. Resolve it from the
 * repo first, then from a scratch install, and fail with one clear line rather than a stack trace.
 */
const require = createRequire(import.meta.url);
let parse;
try {
  ({ parse } = require('@babel/parser'));
} catch {
  try {
    ({ parse } = require('/tmp/ast/node_modules/@babel/parser/lib/index.js'));
  } catch {
    console.error(
      'This audit needs a JSX parser: run `bun add -d @babel/parser` in the repo, or install it anywhere and point the import at it.',
    );
    process.exit(2);
  }
}

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage']);
/** Files another agent owns: counted and reported, but not part of this pass. */
const OWNED_ELSEWHERE = ['src/features/websites'];
const BUTTON_NAMES = new Set(['Button', 'IconButton', 'IconOnlyButton']);
const LETTERS = /[A-Za-z\u0600-\u06FF0-9]/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry.endsWith('.tsx') && !entry.includes('.test.')) out.push(full);
  }
  return out;
}

function attrNamed(opening, name) {
  return (opening.attributes ?? []).find(
    (attribute) => attribute.type === 'JSXAttribute' && attribute.name?.name === name,
  );
}

/** The letters a JSX child renders, if any. */
function childText(node) {
  let text = '';
  const visit = (child) => {
    if (!child) return;
    if (child.type === 'JSXText') {
      text += child.value;
      return;
    }
    if (child.type === 'JSXExpressionContainer') {
      const expression = child.expression;
      if (expression.type === 'StringLiteral') text += expression.value;
      else if (expression.type === 'TemplateLiteral') text += expression.quasis.map((q) => q.value.raw).join('');
      else text += 'x';
      return;
    }
    if (child.type === 'JSXElement') {
      for (const grandchild of child.children ?? []) visit(grandchild);
    }
  };
  for (const child of node.children ?? []) visit(child);
  return text.trim();
}

function walkJsx(node, onElement) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'JSXElement' && node.openingElement) onElement(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) walkJsx(child, onElement);
    } else if (value && typeof value === 'object' && typeof value.type === 'string') {
      walkJsx(value, onElement);
    }
  }
}

const found = [];
for (const file of walk(SRC)) {
  const source = readFileSync(file, 'utf8');
  let ast;
  try {
    ast = parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  } catch {
    continue;
  }
  walkJsx(ast.program, (node) => {
    const opening = node.openingElement;
    const name = opening.name?.type === 'JSXIdentifier' ? opening.name.name : '';
    if (!BUTTON_NAMES.has(name)) return;
    if (LETTERS.test(childText(node))) return;
    const rel = relative(ROOT, file);
    // IconButton names itself from `label` and shows that label as its tooltip, so `label` is the
    // requirement there. A plain Button needs both an aria-label and a title, because only the title
    // makes the shared Tooltip appear.
    const hasLabel = Boolean(attrNamed(opening, 'label'));
    found.push({
      file: rel,
      line: opening.loc?.start.line ?? 0,
      name,
      ariaLabel: name === 'IconButton' ? hasLabel : Boolean(attrNamed(opening, 'aria-label')),
      title: name === 'IconButton' ? hasLabel : Boolean(attrNamed(opening, 'title')),
      ownedElsewhere: OWNED_ELSEWHERE.some((prefix) => rel.startsWith(prefix)),
    });
  });
}

const mine = found.filter((item) => !item.ownedElsewhere);
const missing = mine.filter((item) => !item.ariaLabel || !item.title);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ total: found.length, mine: mine.length, missing: missing.length, items: mine }, null, 1));
} else {
  console.log(`icon-only buttons: ${found.length} (in files owned elsewhere: ${found.length - mine.length})`);
  console.log(`missing an aria-label or a title: ${missing.length}`);
  for (const item of mine) {
    const flags = [item.ariaLabel ? '' : 'no aria-label', item.title ? '' : 'no title'].filter(Boolean).join(', ');
    console.log(`${flags ? 'NEEDS ' : 'ok    '}${item.file}:${item.line}${flags ? ` (${flags})` : ''}`);
  }
}

process.exitCode = missing.length === 0 ? 0 : 1;
