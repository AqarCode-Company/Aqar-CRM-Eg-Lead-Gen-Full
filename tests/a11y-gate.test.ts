import { describe, expect, it } from 'vitest';
import { formatGateFailure, gateFindings } from '../scripts/a11y/gate.mjs';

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
