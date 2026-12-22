import { describe, expect, it } from 'vitest';
import { evaluateGate, formatGateFailure, gateCoverage, gateFindings } from '../scripts/a11y/gate.mjs';

/**
 * The a11y gate's threshold.
 *
 * The audit went green tonight while carrying two serious violations on public legal pages, and
 * nobody reads an artifact on a green run. The gate exists so a serious finding fails the job. It is
 * deliberately narrow: the legacy app still carries unnamed controls and undersized targets, and a
 * gate that fails on those would be switched off within a week, which is worse than no gate.
 *
 * These tests pin the line, so widening it later is a deliberate change with a failing test to
 * explain, not an accident.
 */

const violation = (id: string, impact: string, nodes = 1) => ({
  id,
  impact,
  help: `${id} help`,
  nodes: Array.from({ length: nodes }, () => ({ target: ['a'] })),
});

const route = (name: string, violations: unknown[], extra: Record<string, unknown> = {}) => ({
  name,
  path: `/${name}`,
  axe: { violations },
  ...extra,
});

const record = (overrides: Record<string, unknown> = {}) => ({
  publicRoutes: [],
  routes: [],
  ...overrides,
});

describe('the a11y gate', () => {
  it('fails on a serious violation and names the route and the rule', () => {
    const findings = gateFindings(
      record({ publicRoutes: [route('Data deletion (ar/RTL)', [violation('link-in-text-block', 'serious')])] }),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ route: 'Data deletion (ar/RTL)', rule: 'link-in-text-block', impact: 'serious' });
    const message = formatGateFailure(findings);
    expect(message).toContain('link-in-text-block');
    expect(message).toContain('Data deletion (ar/RTL)');
  });

  it('fails on a critical violation', () => {
    const findings = gateFindings(record({ routes: [route('Dashboard', [violation('aria-required-children', 'critical')])] }));
    expect(findings.map((item) => item.rule)).toEqual(['aria-required-children']);
  });

  it('reports but does not fail on moderate and minor findings', () => {
    const findings = gateFindings(
      record({ routes: [route('Companies (table)', [violation('landmark-one-main', 'moderate'), violation('region', 'minor')])] }),
    );
    expect(findings).toEqual([]);
  });

  it('does not fail on unnamed controls, small targets or translation leaks', () => {
    const findings = gateFindings(
      record({
        routes: [
          route('Contacts', [], { unnamed: [{ role: 'button' }], smallTargets: [{ w: 12, h: 12 }], leaks: [{ kind: 'translation-key' }] }),
        ],
      }),
    );
    expect(findings).toEqual([]);
  });

  it('counts every node of a failing rule separately in the message, and one finding per rule', () => {
    const findings = gateFindings(record({ routes: [route('Reports', [violation('color-contrast', 'serious', 3)])] }));
    expect(findings).toHaveLength(1);
    expect(findings[0].nodes).toBe(3);
  });

  it('ignores a route the run never audited', () => {
    const findings = gateFindings(
      record({ apps: [], appsSkipped: [{ app: 'crm', reason: 'no A11Y_APP_URL configured' }] }),
    );
    expect(findings).toEqual([]);
  });

  it('counts a configured app route like any other', () => {
    const findings = gateFindings(
      record({ apps: [{ ...route('crm /companies', [violation('link-in-text-block', 'serious')]), app: 'crm' }] }),
    );
    expect(findings).toHaveLength(1);
  });

  it('tolerates a record with no axe data at all', () => {
    expect(gateFindings({})).toEqual([]);
    expect(gateFindings({ routes: [{ name: 'x', path: '/x' }] })).toEqual([]);
  });
});

describe('the a11y gate coverage', () => {
  const legacyRecord = record({ routes: [route('Dashboard', [])] });

  it('passes when no app has been extracted and says so', () => {
    const coverage = gateCoverage({ record: legacyRecord, appsOnDisk: [] });
    expect(coverage.failures).toEqual([]);
    expect(coverage.legacy).toBe(1);
  });

  it('fails when an app exists and was not audited', () => {
    const coverage = gateCoverage({
      record: { ...legacyRecord, apps: [], appsSkipped: [{ app: 'crm', reason: 'no A11Y_APP_URL configured' }] },
      appsOnDisk: ['crm'],
    });
    expect(coverage.failures).toEqual([{ app: 'crm', reason: 'no A11Y_APP_URL configured' }]);
  });

  it('passes when the app was audited, and counts its routes', () => {
    const coverage = gateCoverage({
      record: { ...legacyRecord, apps: [{ ...route('crm /companies', []), app: 'crm' }] },
      appsOnDisk: ['crm'],
    });
    expect(coverage.failures).toEqual([]);
    expect(coverage.audited).toEqual(['crm']);
  });

  it('treats an exclusion as explicit: it passes but is named in the output', () => {
    const coverage = gateCoverage({ record: legacyRecord, appsOnDisk: ['crm'], excluded: ['crm'] });
    expect(coverage.failures).toEqual([]);
    expect(coverage.exclusions).toEqual(['crm']);
  });

  it('fails when nothing was audited at all', () => {
    const coverage = gateCoverage({ record: { publicRoutes: [], routes: [] }, appsOnDisk: [] });
    expect(coverage.failures).toHaveLength(1);
    expect(coverage.failures[0].reason).toContain('no route was audited');
  });

  it('fails the whole gate when coverage fails even with no serious findings', () => {
    const gate = evaluateGate({
      record: { ...legacyRecord, apps: [], appsSkipped: [{ app: 'crm', reason: 'no A11Y_APP_URL configured' }] },
      appsOnDisk: ['crm'],
    });
    expect(gate.findings).toEqual([]);
    expect(gate.ok).toBe(false);
    expect(gate.lines.join('\n')).toContain('FAILED: crm');
  });

  it('passes the whole gate on a clean legacy run', () => {
    const gate = evaluateGate({ record: legacyRecord, appsOnDisk: [] });
    expect(gate.ok).toBe(true);
    expect(gate.lines.join('\n')).toContain('no app has been extracted');
  });
});
