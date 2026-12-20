// Generates the machine-readable skills manifest for .agents/skills.
//
// The skills under .agents/skills are the routing surface every agent reads, and
// docs/agents/skills-catalog.md is the hand-written table that explains them. Nothing checked
// that the two stayed in step: a skill could be added, renamed, or lose its Arabic companion
// and the catalog would keep describing the old set. This script writes
// docs/agents/skills-index.json and docs/agents/skills-index.md from the files themselves, and
// records every difference between the directories on disk and the catalog table.
//
// It reads and writes only these inputs and outputs:
//   in:  .agents/skills/*/SKILL.md, .agents/skills/*/SKILL.ar.md, docs/agents/skills-catalog.md
//   out: docs/agents/skills-index.json, docs/agents/skills-index.md
//
// Usage: node scripts/generate-skills-index.mjs [--check]
//   --check exits 1 when the generated files are out of date, for use in a CI gate.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
const CATALOG = path.join(ROOT, 'docs', 'agents', 'skills-catalog.md');
const OUT_JSON = path.join(ROOT, 'docs', 'agents', 'skills-index.json');
const OUT_MD = path.join(ROOT, 'docs', 'agents', 'skills-index.md');
const GENERATED_BY = '.github/workflows/skills-index.yml';
const GENERATOR = 'scripts/generate-skills-index.mjs';

const check = process.argv.includes('--check');

// Frontmatter is the only structured part of a SKILL.md, and it is plain YAML with two fields
// that matter here: name and description. Folded block scalars (description: >) are supported
// because they are the common way a long description is written by hand.
function readFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return {};
  const lines = match[1].split(/\r?\n/);
  const fields = {};
  for (let i = 0; i < lines.length; i += 1) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!field) continue;
    const key = field[1];
    if (key !== 'name' && key !== 'description') continue;
    let value = field[2].trim();
    if (value === '' || value === '>' || value === '|' || value === '>-' || value === '|-') {
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        block.push(lines[i + 1].trim());
        i += 1;
      }
      value = block.join(' ').trim();
    }
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
  }
  return fields;
}

function countLines(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).length - 1;
}

// GitHub checkouts use LF while Windows checkouts may use CRLF. Count the committed representation
// so the generated manifest is stable across operating systems and `core.autocrlf` settings.
function countBytes(file) {
  return Buffer.byteLength(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
}

function readSkills() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  const skills = [];
  for (const entry of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(SKILLS_DIR, entry.name);
    const englishPath = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(englishPath)) continue;
    const frontmatter = readFrontmatter(fs.readFileSync(englishPath, 'utf8'));
    const arabicPath = path.join(dir, 'SKILL.ar.md');
    const hasArabic = fs.existsSync(arabicPath);
    skills.push({
      name: frontmatter.name || entry.name,
      dir: entry.name,
      description: frontmatter.description || '',
      english: {
        path: `.agents/skills/${entry.name}/SKILL.md`,
        lines: countLines(englishPath),
        bytes: countBytes(englishPath),
      },
      arabic: hasArabic
        ? {
            path: `.agents/skills/${entry.name}/SKILL.ar.md`,
            lines: countLines(arabicPath),
            bytes: countBytes(arabicPath),
          }
        : null,
    });
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

// The catalog is a markdown table: | Skill | Use | English | العربية |.
function readCatalog() {
  const rows = new Map();
  if (!fs.existsSync(CATALOG)) return rows;
  for (const line of fs.readFileSync(CATALOG, 'utf8').split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 2) continue;
    const name = cells[0].replace(/[`*]/g, '').trim();
    if (!name || /^-+$/.test(name) || name.toLowerCase() === 'skill') continue;
    rows.set(name, cells[1].replace(/\s+/g, ' ').trim());
  }
  return rows;
}

/**
 * A markdown table cell. The backslash has to be escaped before the pipe: otherwise a value ending
 * in a backslash escapes the pipe that closes its own cell.
 */
function escapeCell(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderMarkdown(manifest) {
  const lines = [];
  lines.push('# Generated skills index');
  lines.push('');
  lines.push(
    `Generated by \`${GENERATOR}\` from \`.agents/skills\` and \`docs/agents/skills-catalog.md\`. ` +
      'Do not edit this file by hand: the `Skills index` workflow rewrites it on every change to the ' +
      'skills or the catalog, and commits only when the output differs. Read `docs/agents/skills-catalog.md` ' +
      'for the routing table an agent should follow.',
  );
  lines.push('');
  lines.push(
    `**${manifest.skill_count} skills** on disk, **${manifest.catalogued_count}** listed in the catalog. ` +
      `${manifest.totals.english_lines} English lines and ${manifest.totals.arabic_lines} Arabic lines.`,
  );
  lines.push('');
  // Two descriptions side by side: the frontmatter one is what an agent's loader reads, the
  // catalog one is the hand-written routing summary. A gap between them is worth seeing.
  lines.push('| Skill | Frontmatter description | Catalog use | English | العربية | Catalog |');
  lines.push('|---|---|---|---|---|---|');
  for (const skill of manifest.skills) {
    const english = `[${skill.english.lines} lines](${skill.english.path.replace('.agents/', '../../.agents/')})`;
    const arabic = skill.arabic
      ? `[${skill.arabic.lines} lines](${skill.arabic.path.replace('.agents/', '../../.agents/')})`
      : 'missing';
    lines.push(
      `| ${escapeCell(skill.name)} | ${escapeCell(skill.description)} | ${escapeCell(skill.catalog_use || '—')} | ${english} | ${arabic} | ${skill.catalogued ? 'listed' : '**not listed**'} |`,
    );
  }
  const drift = manifest.drift;
  lines.push('');
  lines.push('## Drift');
  lines.push('');
  if (drift.missing_from_catalog.length === 0 && drift.missing_from_disk.length === 0) {
    lines.push('None: every skill directory is in the catalog and every catalog row has a directory.');
  } else {
    if (drift.missing_from_catalog.length > 0) {
      lines.push(`- In \`.agents/skills\` but not in the catalog: ${drift.missing_from_catalog.join(', ')}`);
    }
    if (drift.missing_from_disk.length > 0) {
      lines.push(`- In the catalog but not on disk: ${drift.missing_from_disk.join(', ')}`);
    }
  }
  const withoutArabic = manifest.skills.filter((skill) => !skill.arabic).map((skill) => skill.name);
  lines.push(
    withoutArabic.length > 0
      ? `- Without an Arabic companion: ${withoutArabic.join(', ')}`
      : '- Every skill has an Arabic companion.',
  );
  lines.push('');
  return `${lines.join('\n')}`;
}

const skills = readSkills();
const catalog = readCatalog();
const catalogNames = new Set(catalog.keys());
const diskNames = new Set(skills.map((skill) => skill.name));

for (const skill of skills) {
  skill.catalogued = catalogNames.has(skill.name) || catalogNames.has(skill.dir);
  skill.catalog_use = catalog.get(skill.name) || catalog.get(skill.dir) || null;
}

const manifest = {
  $comment:
    'Generated by scripts/generate-skills-index.mjs from .agents/skills and docs/agents/skills-catalog.md. Do not edit by hand; the Skills index workflow rewrites it.',
  generated_by: GENERATED_BY,
  skill_count: skills.length,
  catalogued_count: [...catalogNames].filter((name) => diskNames.has(name)).length,
  totals: {
    english_lines: skills.reduce((sum, skill) => sum + skill.english.lines, 0),
    arabic_lines: skills.reduce((sum, skill) => sum + (skill.arabic ? skill.arabic.lines : 0), 0),
    without_arabic: skills.filter((skill) => !skill.arabic).length,
  },
  skills,
  drift: {
    missing_from_catalog: skills.filter((skill) => !skill.catalogued).map((skill) => skill.name),
    missing_from_disk: [...catalogNames].filter((name) => !diskNames.has(name)).sort(),
  },
};

const json = `${JSON.stringify(manifest, null, 2)}\n`;
const markdown = renderMarkdown(manifest);

if (check) {
  const stale = [];
  if (!fs.existsSync(OUT_JSON) || fs.readFileSync(OUT_JSON, 'utf8') !== json) stale.push(path.relative(ROOT, OUT_JSON));
  if (!fs.existsSync(OUT_MD) || fs.readFileSync(OUT_MD, 'utf8') !== markdown) stale.push(path.relative(ROOT, OUT_MD));
  if (stale.length > 0) {
    console.error(`Skills index is out of date: ${stale.join(', ')}. Run node ${GENERATOR}.`);
    process.exit(1);
  }
  console.log('Skills index is current.');
  process.exit(0);
}

fs.writeFileSync(OUT_JSON, json);
fs.writeFileSync(OUT_MD, markdown);

const drift = manifest.drift;
const summary = [
  `${skills.length} skills`,
  `${manifest.catalogued_count} catalogued`,
  drift.missing_from_catalog.length > 0 ? `not catalogued: ${drift.missing_from_catalog.join(', ')}` : 'catalog complete',
  drift.missing_from_disk.length > 0 ? `catalog rows without a directory: ${drift.missing_from_disk.join(', ')}` : null,
].filter(Boolean);
console.log(`skills index: ${summary.join('; ')}`);
