#!/usr/bin/env node
/**
 * Check that the commands, paths and tables the skills name exist in the tree.
 *
 * A skill is read as instruction. When it says "run `pnpm run check:docs`" or "read
 * `docs/backup-restore.md`" and that script or file is gone, the agent reading it either reports a
 * missing thing or, worse, assumes it worked. `check-docs.mjs` resolves relative markdown links and
 * `generate-skills-index.mjs --check` keeps the catalog and the skills in step; neither looks at a
 * name written in backticks, which is how a skill actually names the thing it wants.
 *
 * Four classes, over every skill in both languages plus `AGENTS.md` and `docs/agents/*.md`:
 *
 *   `pnpm <script>` / `pnpm run <script>`   against package.json (root and each app's)
 *   `node scripts/<name>.mjs`               against the files in the tree
 *   `crm.<table>`                           against `create table` in db/migrations
 *   a repository path                       against the files and directories in the tree
 *
 * Script names, script files and tables fail: each one breaks an agent on its first command. Paths
 * warn, against `scripts/check-skill-refs-baseline.json`, because a skill legitimately names a
 * document it is asking someone to create. The baseline is a ratchet: a warning that is not in it
 * fails, and an entry whose warning has gone also fails, so the file can only shrink.
 *
 * What it does not do: it cannot tell whether a script still does what the skill says, whether a
 * number is still right, or whether a path exists on a branch that has not merged. It is a
 * reference check, not a semantic one.
 *
 *   node scripts/check-skill-references.mjs              # exit 1 on a new failure or warning
 *   node scripts/check-skill-references.mjs --root DIR   # a fixture, with an empty baseline
 *   node scripts/check-skill-references.mjs --write-baseline
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASELINE_NAME = 'check-skill-refs-baseline.json';

/**
 * Records that quote paths on purpose, so they are not scanned as instruction.
 *
 * `skill-improvements.md` is a history: it names the paths that were wrong before they were fixed.
 * `skill-reference-check.md` is the design note for this script: it quotes the stale references it
 * measured and the fixtures this file's test uses.
 */
const NOT_INSTRUCTION = new Set(['skill-improvements.md', 'skill-reference-check.md']);

/**
 * Names a skill uses on purpose although nothing is there yet. Each entry carries the reason and
 * the condition that removes it, so deleting one is a decision rather than a tidy-up.
 */
export const PLANNED = new Map([
  ['api/webhooks/paymob.ts', { skill: 'payments-and-billing', why: 'payments-and-billing names the handler it does not have yet', until: 'the Paymob handler exists' }],
  ['api/webhooks/kashier.ts', { skill: 'payments-and-billing', why: 'payments-and-billing names the handler it does not have yet', until: 'the Kashier handler exists' }],
  ['crm.payment_events', { skill: 'payments-and-billing', why: 'payments-and-billing names the table its event log will use', until: 'the payment events migration lands' }],
  ['crm.website_orders', { skill: 'payments-and-billing', why: 'payments-and-billing names the table website orders will use', until: 'the website orders migration lands' }],
  ['crm.feature_flags', { skill: 'feature-flags-and-rollout', why: 'feature-flags-and-rollout names the table the flag store will use', until: 'the feature flags migration lands' }],
]);

/**
 * A line carrying one of these is describing a target, a change, or a path that is deliberately
 * absent. Both languages, because the Arabic skills are instruction too and the note that designed
 * this check only listed the English words.
 */
const CONTEXT_MARKERS = [
  // English
  'target', 'after #', 'proposed', 'will ', 'planned', 'not yet', 'does not exist', 'no longer',
  'used to', 'previously', 'transitional', 'instead of', 'do not', 'never create', 'anti-pattern',
  'old ', 'there is no', 'does not have',
  // Arabic
  'مخطط', 'مقترح', 'سوف', 'سيتم', 'سيُ', 'لم يعد', 'غير موجود', 'لا يوجد', 'سابقًا', 'سابقا',
  'انتقالي', 'انتقالية', 'القديم', 'القديمة', 'بدلًا من', 'بدلاً من', 'مضاد', 'مرفوض',
];

/** A date anywhere on the line marks it as history rather than instruction. */
const DATE = /\b20\d\d-\d\d-\d\d\b/;

/** pnpm verbs that are not package.json scripts. */
const PNPM_VERBS = new Set(['install', 'i', 'add', 'remove', 'exec', 'dlx', 'why', 'outdated', 'update', 'up']);

const BACKTICK = /`([^`]+)`/g;
const SCRIPT_CALL = /^pnpm (?:run )?([A-Za-z0-9:_.@/-]+)$/;
const NODE_CALL = /^node (scripts\/[A-Za-z0-9_.-]+\.(?:mjs|js|cjs))$/;
const TABLE_REF = /^crm\.([a-z_][a-z0-9_]*)$/;
/** A heading that announces targets or anti-patterns marks every line under it. */
const HEADING = /^#{1,6} /;
const PATH_REF = /^(?:docs|scripts|ops|db|api|tests|src|packages|apps|\.agents|\.github|e2e|loadtest|worker|public|dist)\/[A-Za-z0-9_./-]+$/;
const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.json', '.md', '.css', '.sql', '.yml', '.yaml'];

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'coverage', '.turbo']);

function walk(root, dir = root, files = [], dirs = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { files, dirs };
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      dirs.push(rel);
      walk(root, full, files, dirs);
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return { files, dirs };
}

/**
 * SQL with its comments removed, so a table named only in a comment does not count as existing.
 *
 * A migration that comments out a `create table` is a migration that does not create it: the
 * statement is disabled for the run and the ledger records nothing. Reading the raw file made a
 * commented-out table resolve, so a skill naming it passed while the table was not there - the one
 * way this check could report a table that does not exist as one that does.
 */
export function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

function readScripts(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Object.keys(parsed.scripts ?? {});
  } catch {
    return [];
  }
}

/** The scope: every skill in both languages, `AGENTS.md`, and `docs/agents/*.md` minus the records. */
export function filesInScope(root = DEFAULT_ROOT) {
  const scope = [];
  const skillsDir = path.join(root, '.agents', 'skills');
  const markdown = (dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return markdown(full);
      return entry.name.endsWith('.md') ? [full] : [];
    });
  };
  scope.push(...markdown(skillsDir));
  const agents = path.join(root, 'AGENTS.md');
  if (fs.existsSync(agents)) scope.push(agents);
  const agentsDocs = path.join(root, 'docs', 'agents');
  if (fs.existsSync(agentsDocs)) {
    for (const entry of fs.readdirSync(agentsDocs, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      if (NOT_INSTRUCTION.has(entry.name)) continue;
      scope.push(path.join(agentsDocs, entry.name));
    }
  }
  return scope;
}

/** Shapes that are not a reference: a template, a glob, a line-number citation, a placeholder. */
function isShape(reference) {
  return /[<>*…{}#$]/.test(reference) || /NNNN/.test(reference) || /:\d+$/.test(reference);
}

function marked(line) {
  if (DATE.test(line)) return true;
  const lower = line.toLowerCase();
  return CONTEXT_MARKERS.some((marker) => lower.includes(marker.toLowerCase()));
}

/**
 * Every reference the skills make, split into the ones that resolve and the ones that do not.
 *
 * Returns `{ failures, warnings, scanned }`: a failure is a script name, script file or table that
 * does not exist; a warning is a path that does not.
 */
export function scan(root = DEFAULT_ROOT) {
  const { files, dirs } = walk(root);
  const fileSet = new Set(files);
  const dirSet = new Set(dirs);
  const scripts = new Set([
    ...readScripts(path.join(root, 'package.json')),
    ...(fs.existsSync(path.join(root, 'apps'))
      ? fs.readdirSync(path.join(root, 'apps'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => readScripts(path.join(root, 'apps', entry.name, 'package.json')))
      : []),
  ]);

  const tables = new Set();
  const migrations = path.join(root, 'db', 'migrations');
  if (fs.existsSync(migrations)) {
    for (const entry of fs.readdirSync(migrations)) {
      if (!entry.endsWith('.sql')) continue;
      const sql = stripSqlComments(fs.readFileSync(path.join(migrations, entry), 'utf8')).toLowerCase();
      for (const match of sql.matchAll(/create table (?:if not exists )?(?:crm\.)?([a-z_][a-z0-9_]*)/g)) {
        tables.add(match[1]);
      }
    }
  }

  const resolvePath = (reference) => {
    const clean = reference.replace(/\/+$/, '');
    if (fileSet.has(clean) || dirSet.has(clean)) return true;
    if (files.some((file) => file.startsWith(`${clean}/`))) return true;
    if (EXTENSIONS.some((extension) => fileSet.has(`${clean}${extension}`))) return true;
    return false;
  };

  const failures = [];
  const warnings = [];
  const scope = filesInScope(root);
  let scriptNames = 0;
  let pathRefs = 0;

  for (const file of scope) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let underMarkedHeading = false;
    lines.forEach((line, index) => {
      if (HEADING.test(line)) {
        underMarkedHeading = marked(line);
        return;
      }
      const inMarkedSection = underMarkedHeading || marked(line);
      for (const match of line.matchAll(BACKTICK)) {
        const token = match[1].trim();
        if (!token) continue;

        const planned = PLANNED.get(token);
        if (planned && !rel.startsWith('.agents/skills/' + planned.skill + '/')) {
          failures.push(`${rel}:${index + 1}  ${token} (planned exception belongs to ${planned.skill})`);
          continue;
        }

        const scriptCall = SCRIPT_CALL.exec(token);
        if (scriptCall) {
          scriptNames += 1;
          const name = scriptCall[1];
          if (PNPM_VERBS.has(name)) continue;
          if (!scripts.has(name) && !inMarkedSection) failures.push(`${rel}:${index + 1}  ${token}`);
          continue;
        }

        const nodeCall = NODE_CALL.exec(token);
        if (nodeCall) {
          scriptNames += 1;
          if (!fileSet.has(nodeCall[1]) && !inMarkedSection) failures.push(`${rel}:${index + 1}  ${token}`);
          continue;
        }

        if (isShape(token)) continue;

        const tableRef = TABLE_REF.exec(token);
        if (tableRef && EXTENSIONS.includes(`.${tableRef[1]}`)) continue;
        if (tableRef) {
          if (PLANNED.has(token)) continue;
          if (!tables.has(tableRef[1]) && !inMarkedSection) failures.push(`${rel}:${index + 1}  ${token}`);
          continue;
        }

        if (!PATH_REF.test(token)) continue;
        pathRefs += 1;
        if (PLANNED.has(token)) continue;
        if (!resolvePath(token) && !inMarkedSection) warnings.push(`${rel}:${index + 1}  ${token}`);
      }
    });
  }

  // Zero of everything is a broken run, not a clean one: a filter that eats the whole tree, a scope
  // that reads nothing, or a path that stopped matching would all look like success otherwise.
  const emptyScope = scope.length === 0 || (scriptNames === 0 && pathRefs === 0);

  return { failures, warnings, scanned: scope.length, scriptNames, pathRefs, emptyScope };
}

export function loadBaseline(file = path.join(DEFAULT_ROOT, 'scripts', BASELINE_NAME)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const allowed = new Set();
    for (const [file_, tokens] of Object.entries(parsed.warnings ?? {})) {
      for (const token of tokens) allowed.add(`${file_}  ${token}`);
    }
    return { allowed, reasons: parsed._debt ?? {} };
  } catch {
    return { allowed: new Set(), reasons: {} };
  }
}

function baselinePath(root) {
  return path.join(root, 'scripts', BASELINE_NAME);
}

function main(argv) {
  const rootIndex = argv.indexOf('--root');
  const fixture = rootIndex !== -1;
  const root = fixture ? path.resolve(argv[rootIndex + 1]) : DEFAULT_ROOT;
  const { failures, warnings, scanned, emptyScope } = scan(root);

  if (argv.includes('--write-baseline')) {
    const existing = loadBaseline(baselinePath(root));
    const byFile = {};
    for (const warning of warnings) {
      const [where, token] = warning.split(/\s{2,}/);
      const file = where.split(':')[0];
      byFile[file] = byFile[file] ?? [];
      if (!byFile[file].includes(token)) byFile[file].push(token);
    }
    const output = {
      _note: 'Paths a skill names on purpose although nothing is there yet. The gate fails on a warning that is not listed here and on an entry that no longer warns, so this file can only shrink. Every entry carries why it is here and what removes it.',
      _debt: existing.reasons,
      warnings: Object.fromEntries(Object.entries(byFile).sort(([a], [b]) => a.localeCompare(b))),
    };
    fs.writeFileSync(baselinePath(root), `${JSON.stringify(output, null, 2)}\n`);
    console.log(`skill references: wrote ${warnings.length} path warning(s) to ${path.relative(root, baselinePath(root))}`);
    return failures.length ? 1 : 0;
  }

  const { allowed } = fixture ? { allowed: new Set() } : loadBaseline(baselinePath(root));
  const unlisted = warnings.filter((warning) => {
    const [where, token] = warning.split(/\s{2,}/);
    return !allowed.has(`${where.split(':')[0]}  ${token}`);
  });
  const seen = new Set(warnings.map((warning) => {
    const [where, token] = warning.split(/\s{2,}/);
    return `${where.split(':')[0]}  ${token}`;
  }));
  const stale = [...allowed].filter((entry) => !seen.has(entry));

  if (emptyScope) {
    console.error('skill references: the scan read nothing - no skills, no script names and no paths. That is a broken run, not a clean one.');
    return 1;
  }

  for (const failure of failures) console.error(`  fail  ${failure}`);
  for (const warning of unlisted) console.error(`  warn  ${warning}`);
  for (const entry of stale) console.error(`  stale baseline entry, remove it  ${entry}`);

  if (failures.length || unlisted.length || stale.length) {
    console.error(
      `skill references: ${failures.length} broken command(s), ${unlisted.length} new path warning(s), `
      + `${stale.length} stale baseline entr(ies), across ${scanned} files.`,
    );
    return 1;
  }

  console.log(
    `skill references: every command and every path named in a skill resolves `
    + `(${scanned} files, ${warnings.length} baselined path(s))`,
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}