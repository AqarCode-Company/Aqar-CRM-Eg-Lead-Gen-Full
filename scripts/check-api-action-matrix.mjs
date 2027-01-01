import { readFileSync } from 'node:fs';
import ts from 'typescript';

const dbPath = 'api/_lib/db.ts';
const matrixPath = 'docs/security/action-level-authorization-matrix.md';
const dbText = readFileSync(dbPath, 'utf8');
const matrix = readFileSync(matrixPath, 'utf8');
const source = ts.createSourceFile(dbPath, dbText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const actions = new Set();
function visit(node) {
  if (
    ts.isSwitchStatement(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'action'
  ) {
    for (const clause of node.caseBlock.clauses) {
      if (ts.isCaseClause(clause) && ts.isStringLiteral(clause.expression)) {
        actions.add(clause.expression.text);
      }
    }
  }
  ts.forEachChild(node, visit);
}
visit(source);

if (actions.size === 0) {
  throw new Error('Could not find the DB action dispatcher switch in api/_lib/db.ts.');
}

const missing = [...actions].filter((action) => !matrix.includes('`' + action + '`')).sort();
if (missing.length > 0) {
  console.error(`Security action matrix is missing ${missing.length} of ${actions.size} registered DB actions:`);
  for (const action of missing) console.error(`- ${action}`);
  process.exitCode = 1;
} else {
  console.log(`Security action matrix covers all ${actions.size} registered DB actions.`);
}
