import { readFileSync } from 'node:fs';

const dbPath = 'api/_lib/db.ts';
const matrixPath = 'docs/security/action-level-authorization-matrix.md';
const dbText = readFileSync(dbPath, 'utf8');
const matrix = readFileSync(matrixPath, 'utf8');

// Direct dispatcher cases use six-space indentation; nested switch cases are deeper.
// Keep this dependency-free so CI can run it before pnpm setup/install.
const actions = new Set([...dbText.matchAll(/^ {6}case '([^']+)':/gm)].map((match) => match[1]));

if (actions.size === 0) {
  throw new Error('Could not find top-level DB action cases in api/_lib/db.ts.');
}

const missing = [...actions].filter((action) => !matrix.includes('`' + action + '`')).sort();
if (missing.length > 0) {
  console.error('Security action matrix is missing ' + missing.length + ' of ' + actions.size + ' registered DB actions:');
  for (const action of missing) console.error('- ' + action);
  process.exitCode = 1;
} else {
  console.log('Security action matrix covers all ' + actions.size + ' registered DB actions.');
}