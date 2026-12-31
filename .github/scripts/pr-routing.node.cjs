const test = require('node:test');
const assert = require('node:assert/strict');
const { planRouting, routePullRequest } = require('./pr-routing.cjs');
const config = require('./roles.json');

const eligible = [...new Set([...config.fallback, ...config.roles.flatMap(role => role.reviewers)])];
const plan = overrides => planRouting({
  number: 42, files: [], author: 'aqarcode', eligible, ...overrides,
});

test('routes data, backend and tests to independent configured owners', () => {
  const result = plan({ files: ['db/migrations/0099_example.sql', 'api/_lib/db.ts', 'api/_lib/db.test.ts'] });
  for (const role of ['data', 'backend', 'testing']) assert.ok(result.roles.includes(role));
  assert.ok(result.reviewers.length);
  assert.ok(!result.reviewers.includes('aqarcode'));
  assert.equal(new Set(result.reviewers).size, result.reviewers.length);
  assert.equal(result.assignee, 'aqarcode');
});

test('keeps existing assignments and review requests and defers drafts', () => {
  const input = { files: ['apps/crm-sales/app/page.tsx'], assignees: ['Mostafa-SAID7'] };
  const first = plan(input);
  const second = plan({ ...input, requested: first.reviewers });
  assert.equal(second.assignee, null);
  assert.deepEqual(second.reviewers, []);
  assert.deepEqual(plan({ ...input, draft: true }).reviewers, []);
  assert.deepEqual(plan({ ...input, reviewed: first.reviewers }).reviewers, []);
});

test('respects explicit role labels and excludes unauthorized reviewers', () => {
  const result = plan({ labels: ['review:security'], eligible: ['aqarcode', 'boody-gadoo'] });
  assert.deepEqual(result.roles, ['security']);
  assert.deepEqual(result.reviewers, ['boody-gadoo']);
  const missing = plan({ labels: ['review:security'], eligible: ['aqarcode'] });
  assert.deepEqual(missing.uncovered, ['security']);
  assert.deepEqual(missing.reviewers, []);
});

test('routes unknown files to a fallback and rotates owners', () => {
  const first = plan({ files: ['unknown/file.xyz'] });
  assert.equal(first.reviewers.length, 1);
  const a = plan({ number: 1, files: ['db/migrations/0099.sql'] });
  const b = plan({ number: 2, files: ['db/migrations/0099.sql'] });
  assert.notDeepEqual(a.reviewers, b.reviewers);
});

test('does not route routine documentation updates as architecture work', () => {
  const result = plan({ files: ['apps/crm-sales/app/page.tsx', 'docs/architecture/page-integration-audit/crm-sales.md'] });
  assert.ok(!result.roles.includes('documentation'));
  assert.ok(!result.roles.includes('architecture'));
});

test('routes product and domain docs while keeping source files out of the testing role', () => {
  const source = plan({ files: ['apps/crm-sales/features/companies/CompanyForm.tsx'] });
  assert.ok(source.roles.includes('frontend'));
  assert.ok(source.roles.includes('ui-ux'));
  assert.ok(!source.roles.includes('testing'));
  const tests = plan({ files: ['apps/crm-sales/features/companies/CompanyForm.test.tsx'] });
  assert.ok(tests.roles.includes('testing'));
  const routingTests = plan({ files: ['.github/scripts/pr-routing.node.cjs'] });
  assert.ok(routingTests.roles.includes('testing'));
  for (const [file, role] of [
    ['packages/shared-utils/src/writableLocation.ts', 'architecture'],
    ['packages/typescript-config/tsconfig.json', 'architecture'],
    ['packages/design-tokens/src/index.ts', 'design'],
    ['packages/testing/src/index.ts', 'testing'],
  ]) {
    assert.ok(plan({ files: [file] }).roles.includes(role), `${file} routes to ${role}`);
  }
  const product = plan({ files: ['docs/architecture/domain-ownership-matrix.md'] });
  assert.ok(product.roles.includes('product-management'));
  assert.ok(product.roles.includes('architecture'));
});

test('every configured role has at least one reviewer and unique role names', () => {
  assert.equal(new Set(config.roles.map(role => role.name)).size, config.roles.length);
  for (const role of config.roles) {
    assert.ok(role.paths.length, role.name);
    assert.ok(role.reviewers.length, role.name);
  }
});

test('keeps review requests within GitHub limits and reports uncovered roles', () => {
  const saved = config.roles.map(role => [...role.reviewers]);
  try {
    config.roles.forEach((role, index) => {
      role.reviewers = ['specialist-' + index];
    });
    const result = plan({
      labels: config.roles.map(role => 'review:' + role.name),
      eligible: config.roles.map((_, index) => 'specialist-' + index),
    });
    assert.equal(result.reviewers.length, 15);
    assert.ok(result.uncovered.length > 0);
  } finally {
    config.roles.forEach((role, index) => {
      role.reviewers = saved[index];
    });
  }
});

test('ignores unsuccessful or unrelated signals', async () => {
  await routePullRequest({ context: { payload: { workflow_run: { event: 'push', conclusion: 'success' } } } });
  await routePullRequest({ context: { payload: { workflow_run: { event: 'pull_request', conclusion: 'failure' } } } });
});
