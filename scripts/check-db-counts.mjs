#!/usr/bin/env node
/**
 * Check the numbers the documentation states about the migration chain against the tree.
 *
 * The chain's size appears in ten documents: the root README (twice), CONTRIBUTING, the docs index,
 * the database overview, the object inventory (twice), the migration strategy, the current-state
 * assessment, the canonical entity registry, and both languages of the `database-migrations` skill.
 * Every one of them has been wrong at least once, and the last drift was an off-by-one that survived
 * review because the number looked plausible.
 *
 * So the numbers are checked, not trusted. This script reads `db/migrations/`, works out the facts
 * (first version, last version, up-file count, table count), and then holds each stated number to
 * the fact it claims. It also checks the chain's own shape: every up file has a down file, every
 * down file has an up file, versions are unique, and they run from 0000 without a gap.
 *
 * A claim whose pattern no longer matches its document is itself a failure: a document that changed
 * shape would otherwise quietly stop being checked.
 *
 *   node scripts/check-db-counts.mjs            # exit 1 on any mismatch
 *   node scripts/check-db-counts.mjs --root DIR # check a fixture instead of this repository
 *
 * Historical documents are deliberately not checked. `consolidation-report.md`, the Phase 4 scope
 * note in `relational-ownership-and-integrity-map.md`, `schema-inventory.md`, the phase-0
 * acceptance report, `discovery.md`, `architecture-map.md`, `documentation-register.md`,
 * `skills-coverage.md` and the chatbot staging runbook describe the chain as it stood when they
 * were written, and rewriting their numbers would falsify the record.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Each claim names a document, the pattern that carries a number, and which fact each group states. */
export const CLAIMS = [
  {
    file: 'README.md',
    re: /SQL migrations \((\d{4})[–-](\d{4})\)/,
    facts: ['first', 'last'],
  },
  {
    file: 'README.md',
    re: /versioned SQL migrations \(`db\/migrations\/\d{4}`[–-]`(\d{4})`\)/,
    facts: ['last'],
  },
  {
    file: 'CONTRIBUTING.md',
    re: /chain currently runs `(\d{4})` to `(\d{4})`, (\d+)\s+migrations/,
    facts: ['first', 'last', 'upCount'],
  },
  {
    file: 'docs/database/migration-object-inventory.md',
    re: /\*\*Scope:\*\* Migration files `(\d{4})`[–-]`(\d{4})`/,
    facts: ['first', 'last'],
  },
  {
    file: 'docs/domain/canonical-entity-registry.md',
    re: /\*\*(\d+) distinct tables\*\* in schema `crm` across migrations `(\d{4})`[–-]`(\d{4})`/,
    facts: ['tableCount', 'first', 'last'],
  },
  {
    file: 'docs/README.md',
    re: /(\d+) paired migrations \(`(\d{4})` to `(\d{4})`\)/,
    facts: ['upCount', 'first', 'last'],
  },
  {
    file: 'docs/database/overview.md',
    re: /versioned SQL migrations \(`(\d{4})` through `(\d{4})`\)/,
    facts: ['first', 'last'],
  },
  {
    file: 'docs/database/migration-object-inventory.md',
    re: /migration range `(\d{4})`[–-]`(\d{4})`/,
    facts: ['first', 'last'],
  },
  {
    file: 'docs/database/migration-object-inventory.md',
    re: /chain defines (\d+) tables/,
    facts: ['tableCount'],
  },
  {
    file: 'docs/architecture/migration-compatibility-strategy.md',
    re: /contains (\d+) up migrations through `(\d{4})`/,
    facts: ['upCount', 'last'],
  },
  {
    file: 'docs/architecture/current-state-assessment.md',
    re: /runs `(\d{4})` to `(\d{4})`/,
    facts: ['first', 'last'],
  },
  {
    file: '.agents/skills/database-migrations/SKILL.md',
    re: /Current range \| `(\d{4})`[–-]`(\d{4})`, (\d+) up files/,
    facts: ['first', 'last', 'upCount'],
  },
  {
    file: '.agents/skills/database-migrations/SKILL.ar.md',
    re: /النطاق الحالي `(\d{4})`[–-]`(\d{4})`، (\d+) ملف/,
    facts: ['first', 'last', 'upCount'],
  },
];

/** Work out the chain's facts from the migration files themselves. */
export function readChain(root = DEFAULT_ROOT) {
  const dir = path.join(root, 'db', 'migrations');
  const entries = fs.readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
  const up = entries.filter((name) => !name.endsWith('.down.sql'));
  const down = new Set(entries.filter((name) => name.endsWith('.down.sql')));
  const versions = up.map((name) => name.slice(0, 4));

  const tables = new Set();
  for (const name of up) {
    const sql = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const match of sql.matchAll(/create table (?:if not exists )?"?([\w.]+)"?/gi)) {
      tables.add(match[1].split('.').pop().toLowerCase());
    }
    for (const match of sql.matchAll(/drop table (?:if exists )?"?([\w.]+)"?/gi)) {
      tables.delete(match[1].split('.').pop().toLowerCase());
    }
  }

  return {
    dir,
    up,
    down,
    versions,
    facts: {
      first: versions[0] ?? '0000',
      last: versions[versions.length - 1] ?? '0000',
      upCount: String(up.length),
      tableCount: String(tables.size),
    },
  };
}

/** Check the chain's own shape: pairing, uniqueness, and a gap-free run from 0000. */
export function checkShape(chain) {
  const errors = [];
  const downs = new Set([...chain.down].map((name) => name.slice(0, 4)));

  for (const name of chain.up) {
    if (!chain.down.has(name.replace(/\.sql$/, '.down.sql'))) {
      errors.push(`db/migrations/${name}: no paired .down.sql`);
    }
  }
  for (const name of chain.down) {
    if (!chain.up.includes(name.replace(/\.down\.sql$/, '.sql'))) {
      errors.push(`db/migrations/${name}: no paired up migration`);
    }
  }

  const seen = new Set();
  for (const version of chain.versions) {
    if (seen.has(version)) errors.push(`db/migrations: version ${version} appears twice`);
    seen.add(version);
  }

  const highest = Number(chain.facts.last);
  for (let n = 0; n <= highest; n += 1) {
    const version = String(n).padStart(4, '0');
    if (!seen.has(version)) {
      errors.push(
        `db/migrations: no migration ${version}; the chain must run from 0000 without a gap (a number held by an unmerged branch closes on merge, so a gap on main is a mistake)`,
      );
    }
  }

  if (downs.size !== chain.down.size) {
    errors.push('db/migrations: two down files share a version');
  }

  return errors;
}

/** Hold every stated number to the fact it claims. */
export function checkClaims(root, chain) {
  const errors = [];
  const checked = [];

  for (const claim of CLAIMS) {
    const file = path.join(root, claim.file);
    if (!fs.existsSync(file)) {
      errors.push(`${claim.file}: document is missing, so its numbers are unchecked`);
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    const match = claim.re.exec(content);
    if (!match) {
      errors.push(
        `${claim.file}: no statement matched ${claim.re}; the document changed shape, so update the pattern in scripts/check-db-counts.mjs`,
      );
      continue;
    }

    const line = content.slice(0, match.index).split('\n').length;
    claim.facts.forEach((fact, index) => {
      const stated = match[index + 1];
      const actual = chain.facts[fact];
      if (stated !== actual) {
        errors.push(
          `${claim.file}:${line}: says ${fact} ${stated}, the tree has ${actual}`,
        );
      }
    });
    checked.push(`${claim.file}:${line}`);
  }

  return { errors, checked };
}

function main(argv) {
  if (argv.includes('--list-claims')) {
    // The test builds its fixture from this list instead of importing the module, so it cannot
    // drift from the claims and it does not need a type declaration for a .mjs file.
    console.log(JSON.stringify([...new Set(CLAIMS.map((claim) => claim.file))], null, 2));
    return;
  }
  const rootIndex = argv.indexOf('--root');
  const root = rootIndex === -1 ? DEFAULT_ROOT : path.resolve(argv[rootIndex + 1]);
  const chain = readChain(root);
  const shapeErrors = checkShape(chain);
  const { errors: claimErrors, checked } = checkClaims(root, chain);
  const errors = [...shapeErrors, ...claimErrors];

  if (errors.length) {
    for (const error of errors) console.error(error);
    console.error(`db counts: ${errors.length} mismatch${errors.length === 1 ? '' : 'es'}`);
    process.exit(1);
  }

  const { first, last, upCount, tableCount } = chain.facts;
  console.log(
    `db counts: ${upCount} up, ${chain.down.size} down, ${first}-${last}, ${tableCount} tables; ${checked.length} statements in ${new Set(CLAIMS.map((c) => c.file)).size} documents agree`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2));
}
