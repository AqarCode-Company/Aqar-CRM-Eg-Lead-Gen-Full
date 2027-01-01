#!/usr/bin/env node
/**
 * Cyclomatic complexity analysis (zero dependencies).
 *
 * Counts decision points per function-like block in .ts/.tsx/.js/.mjs sources:
 *   if, for, while, do, case, catch, ternary ?:, &&, ||, ??
 *
 * Usage (repo root):
 *   node scripts/check-complexity.mjs
 *   node scripts/check-complexity.mjs --max 15 --top 30
 *   node scripts/check-complexity.mjs --paths apps/growth-operations packages
 *   node scripts/check-complexity.mjs --json
 *   node scripts/check-complexity.mjs --report
 *
 * Exit 1 when any function exceeds --max (default 20), unless --report.
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = process.cwd();
const DEFAULT_PATHS = ['apps', 'packages', 'scripts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const IGNORE_DIR = new Set([
  'node_modules', 'dist', 'build', '.next', 'coverage', '.turbo', '.git',
  'artifacts', 'out', 'storybook-static', '.vercel', 'playwright-report',
]);

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  return process.argv[i + 1] ?? fallback;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

const maxComplexity = Number(arg('max', '20'));
const topN = Number(arg('top', '25'));
const asJson = hasFlag('json');
const reportOnly = hasFlag('report');

const pathsArg = [];
for (let i = 0; i < process.argv.length; i++) {
  if (process.argv[i] === '--paths') {
    let j = i + 1;
    while (j < process.argv.length && !process.argv[j].startsWith('--')) {
      pathsArg.push(process.argv[j++]);
    }
  }
}
const scanRoots = (pathsArg.length ? pathsArg : DEFAULT_PATHS).map((p) => join(ROOT, p));

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (IGNORE_DIR.has(ent.name)) continue;
    if (ent.name.startsWith('.') && ent.isDirectory()) continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(extname(ent.name))) out.push(full);
  }
  return out;
}

function stripNoise(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const n2 = src[i + 1];
    if (c === '/' && n2 === '/') {
      out += '  ';
      i += 2;
      while (i < n && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && n2 === '*') {
      out += '  ';
      i += 2;
      while (i < n - 1 && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      out += '  ';
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += ' ';
      i++;
      while (i < n) {
        if (src[i] === '\\') { out += '  '; i += 2; continue; }
        if (src[i] === q) { out += ' '; i++; break; }
        if (q === '`' && src[i] === '$' && src[i + 1] === '{') {
          out += '  ';
          i += 2;
          let depth = 1;
          while (i < n && depth > 0) {
            if (src[i] === '{') depth++;
            else if (src[i] === '}') depth--;
            out += src[i] === '\n' ? '\n' : ' ';
            i++;
          }
          continue;
        }
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function scoreBody(body) {
  let c = 1;
  const ternaries = body.match(/\?[^?:;\n{]*:/g);
  if (ternaries) c += ternaries.length;
  const patterns = [/\bif\b/g, /\bfor\b/g, /\bwhile\b/g, /\bdo\b/g, /\bcase\b/g, /\bcatch\b/g, /&&/g, /\|\|/g, /\?\?/g];
  for (const re of patterns) {
    const hits = body.match(re);
    if (hits) c += hits.length;
  }
  return c;
}

function analyzeSource(filePath, original) {
  const text = stripNoise(original);
  const results = [];
  const patterns = [
    { re: /(?:async\s+)?function\s*\*?\s*([A-Za-z0-9_$]+)?\s*\([^)]*\)\s*\{/g, group: 1 },
    { re: /(?:public|private|protected|static|async|get|set|override|\*)\s+([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{/g, group: 1 },
    { re: /(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{/g, group: 1 },
    { re: /(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?[A-Za-z0-9_$]+\s*=>\s*\{/g, group: 1 },
  ];
  const seen = new Set();
  for (const { re, group } of patterns) {
    let m;
    while ((m = re.exec(text)) !== null) {
      const name = m[group] || '<anonymous>';
      if (seen.has(m.index)) continue;
      seen.add(m.index);
      const braceStart = m.index + m[0].lastIndexOf('{');
      let depth = 0;
      let end = braceStart;
      for (let i = braceStart; i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}') {
          depth--;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
      const body = text.slice(braceStart, end + 1);
      results.push({
        file: relative(ROOT, filePath).replace(/\\/g, '/'),
        name,
        line: lineOf(original, Math.min(m.index, Math.max(0, original.length - 1))),
        complexity: scoreBody(body),
      });
    }
  }
  return results;
}

const files = scanRoots.flatMap((r) => walk(r));
const all = [];
for (const f of files) {
  try {
    all.push(...analyzeSource(f, readFileSync(f, 'utf8')));
  } catch (err) {
    console.error(`warn: skip ${relative(ROOT, f)}: ${err.message}`);
  }
}

all.sort((a, b) => b.complexity - a.complexity || a.file.localeCompare(b.file));
const violations = all.filter((r) => r.complexity > maxComplexity);
const avg = all.length === 0 ? 0 : all.reduce((s, r) => s + r.complexity, 0) / all.length;

if (asJson) {
  console.log(JSON.stringify({
    max: maxComplexity,
    functions: all.length,
    files: files.length,
    average: Number(avg.toFixed(2)),
    violations: violations.length,
    top: all.slice(0, topN),
    overMax: violations,
  }, null, 2));
} else {
  console.log(`Cyclomatic complexity — scanned ${files.length} files, ${all.length} functions`);
  console.log(`Threshold: ${maxComplexity} · average: ${avg.toFixed(2)} · over max: ${violations.length}`);
  console.log('');
  console.log(`Top ${Math.min(topN, all.length)} by complexity:`);
  for (const r of all.slice(0, topN)) {
    const mark = r.complexity > maxComplexity ? ' ✗' : '';
    console.log(`  ${String(r.complexity).padStart(3)}  ${r.file}:${r.line}  ${r.name}${mark}`);
  }
  if (violations.length) {
    console.log('');
    console.log(`Violations (> ${maxComplexity}): ${violations.length}`);
    for (const r of violations.slice(0, 40)) {
      console.log(`  ${r.complexity}  ${r.file}:${r.line}  ${r.name}`);
    }
    if (violations.length > 40) console.log(`  … +${violations.length - 40} more`);
  }
}

if (!reportOnly && violations.length > 0) process.exitCode = 1;
