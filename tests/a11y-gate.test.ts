import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateGate, formatCoverage, formatGateFailure, gateCoverage, gateFindings, parseExclusions } from '../scripts/a11y/gate.mjs';
import { appRouteRenderFailure } from '../scripts/a11y/app-route.mjs';

/**
 * The a11y gate's threshold.
 *
 * The audit went green tonight while carrying two serious violations on public legal pages, and
 * nobody reads an artifact on a green run. The gate exists so a serious finding fails the job. It is
 * deliberately narrow: a gate that also fails on advisory findings would be switched off within a
 * week, which is worse than no gate.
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
  apps: [],
  ...overrides,
});


describe('extracted app route render readiness', () => {
  const request = {
    requestedUrl: 'http://127.0.0.1:3102/',
    expectedPath: '/competitors',
    finalUrl: 'http://127.0.0.1:3102/competitors',
    status: 200,
    mainCount: 1,
    hasLoginForm: false,
    hasLoading: false,
    bodyText: 'Competitors directory',
  };

  it('accepts a rendered app route after an in-origin redirect', () => {
    expect(appRouteRenderFailure(request)).toBeNull();
  });

  it('rejects a redirect that renders a different in-origin route', () => {
    expect(appRouteRenderFailure({
      ...request,
      requestedUrl: 'http://127.0.0.1:3102/',
      expectedPath: '/',
    })).toContain('instead of the expected route');
  });

  it('rejects a protected app route that only renders the signed-out login screen', () => {
    expect(appRouteRenderFailure({ ...request, hasLoginForm: true })).toContain('signed-out login form');
  });

  it('accepts the explicit login route so its accessibility can be audited', () => {
    expect(appRouteRenderFailure({
      ...request,
      requestedUrl: 'http://127.0.0.1:3102/login',
      expectedPath: '/login',
      finalUrl: 'http://127.0.0.1:3102/login',
      hasLoginForm: true,
    })).toBeNull();
  });

  it('accepts a sign-in route the run declares signed-out, not only the literal /login path', () => {
    // growth-operations serves its sign-in screen at /sign-in, and solution-studio and
    // delivery-success serve it at / through their session gate. Without the declaration those
    // three could only ever be audited as failures, which is why they sat excluded.
    expect(appRouteRenderFailure({
      ...request,
      requestedUrl: 'http://127.0.0.1:3700/sign-in',
      expectedPath: '/sign-in',
      finalUrl: 'http://127.0.0.1:3700/sign-in',
      hasLoginForm: true,
      signedOut: true,
    })).toBeNull();
  });

  it('rejects a declared sign-in route that only renders an auth configuration placeholder', () => {
    expect(appRouteRenderFailure({
      ...request,
      requestedUrl: 'http://127.0.0.1:3103/login',
      expectedPath: '/login',
      finalUrl: 'http://127.0.0.1:3103/login',
      hasLoginForm: false,
      signedOut: true,
    })).toContain('did not render its login form');
  });

  it('accepts a declared public page only while it asks for no account', () => {
    const offer = {
      ...request,
      requestedUrl: 'http://127.0.0.1:3104/offer',
      expectedPath: '/offer',
      finalUrl: 'http://127.0.0.1:3104/offer',
      signedOut: true,
      publicPage: true,
    };
    expect(appRouteRenderFailure({ ...offer, hasLoginForm: false })).toBeNull();
    expect(appRouteRenderFailure({ ...offer, hasLoginForm: true })).toContain('public page rendered the login form');
  });

  it('still rejects a login form on a route that was not declared signed-out', () => {
    expect(appRouteRenderFailure({
      ...request,
      requestedUrl: 'http://127.0.0.1:3700/sign-in',
      expectedPath: '/sign-in',
      finalUrl: 'http://127.0.0.1:3700/sign-in',
      hasLoginForm: true,
      signedOut: false,
    })).toContain('signed-out login form');
  });

  it('rejects loading placeholders instead of treating them as completed screens', () => {
    expect(appRouteRenderFailure({ ...request, hasLoading: true })).toContain('loading state');
  });

  it('rejects HTTP errors and pages without a main landmark', () => {
    expect(appRouteRenderFailure({ ...request, status: 404 })).toContain('HTTP 404');
    expect(appRouteRenderFailure({ ...request, mainCount: 0 })).toContain('main landmark');
  });

  it('rejects a route that rendered more than one main landmark', () => {
    // `Boolean(document.querySelector('main'))` answered "is there one", so a page that nested a
    // second main inside the shell's main passed this check and was counted as covered.
    expect(appRouteRenderFailure({ ...request, mainCount: 2 }))
      .toBe('rendered 2 main landmarks for one route; a page has exactly one main');
    expect(appRouteRenderFailure({ ...request, mainCount: 3 })).toContain('3 main landmarks');
  });

  it('rejects redirects away from the app origin', () => {
    expect(appRouteRenderFailure({ ...request, finalUrl: 'https://accounts.example.com/login' })).toContain('left the app origin');
  });
});

describe('the a11y gate', () => {
  it('fails on a serious violation and names the route and the rule', () => {
    const findings = gateFindings(
      record({ apps: [route('Data deletion (ar/RTL)', [violation('link-in-text-block', 'serious')])] }),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ route: 'Data deletion (ar/RTL)', rule: 'link-in-text-block', impact: 'serious' });
    const message = formatGateFailure(findings);
    expect(message).toContain('link-in-text-block');
    expect(message).toContain('Data deletion (ar/RTL)');
  });

  it('names the element and what was measured on it', () => {
    const finding = { ...violation('color-contrast', 'serious'), nodes: [{ target: '.badge > span', summary: 'Fix any:\n  contrast of 3.9' }] };
    const message = formatGateFailure(gateFindings(record({ apps: [route('Competitors (light)', [finding])] })));
    expect(message).toContain('.badge > span: Fix any: contrast of 3.9');
  });

  it('fails on a critical violation', () => {
    const findings = gateFindings(record({ apps: [route('Dashboard', [violation('aria-required-children', 'critical')])] }));
    expect(findings.map((item) => item.rule)).toEqual(['aria-required-children']);
  });

  it('reports but does not fail on moderate and minor findings', () => {
    const findings = gateFindings(
      record({ apps: [route('Companies (table)', [violation('landmark-one-main', 'moderate'), violation('region', 'minor')])] }),
    );
    expect(findings).toEqual([]);
  });

  it('does not fail on unnamed controls, small targets or translation leaks', () => {
    const findings = gateFindings(
      record({
        apps: [
          route('Contacts', [], { unnamed: [{ role: 'button' }], smallTargets: [{ w: 12, h: 12 }], leaks: [{ kind: 'translation-key' }] }),
        ],
      }),
    );
    expect(findings).toEqual([]);
  });

  it('counts every node of a failing rule separately in the message, and one finding per rule', () => {
    const findings = gateFindings(record({ apps: [route('Reports', [violation('color-contrast', 'serious', 3)])] }));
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
    expect(gateFindings({ apps: [{ name: 'x', path: '/x' }] })).toEqual([]);
  });
});

describe('the a11y gate coverage', () => {
  // A clean run now includes the spacing measurement: the gate fails a record with none, because
  // a record with no measurements is a run that did not measure, not a clean one.
  const spacing = {
    scale: [0, 4, 8, 12, 16, 24, 32],
    auth: [],
    apps: [{
      app: 'crm',
      path: '/',
      found: [
        { region: 'header', selector: '.crm-shell-header', values: { 'padding-top': 8 }, offScale: [] },
        { region: 'card', selector: '.crm-card', values: { 'padding-top': 16 }, offScale: [] },
      ],
      missing: [],
    }],
  };
  const measured = record({ spacing });
  const cleanRun = { ...measured, apps: [{ ...route('crm /', []), app: 'crm' }] };

  it('fails when an app route only rendered its signed-out login screen', () => {
    const coverage = gateCoverage({
      record: {
        ...measured,
        apps: [],
        appsRouteFailures: [{
          app: 'market-research',
          path: '/',
          finalUrl: 'http://127.0.0.1:3102/competitors',
          reason: 'rendered the signed-out login form instead of the authenticated app route',
        }],
      },
      appsOnDisk: ['market-research'],
    });
    expect(coverage.failures).toEqual([{
      app: 'market-research /',
      reason: 'rendered the signed-out login form instead of the authenticated app route (final URL: http://127.0.0.1:3102/competitors)',
    }]);
    expect(formatCoverage(coverage, { appsOnDisk: ['market-research'] })).toContain('FAILED: market-research /');
  });

  it('fails when an app exists and was not audited', () => {
    const coverage = gateCoverage({
      record: { ...measured, apps: [], appsSkipped: [{ app: 'crm', reason: 'no A11Y_APP_URL configured' }] },
      appsOnDisk: ['crm'],
    });
    expect(coverage.failures).toEqual([{ app: 'crm', reason: 'no A11Y_APP_URL configured' }]);
  });

  it('passes when the app was audited, and counts its routes', () => {
    const coverage = gateCoverage({
      record: { ...measured, apps: [{ ...route('crm /companies', []), app: 'crm' }] },
      appsOnDisk: ['crm'],
    });
    expect(coverage.failures).toEqual([]);
    expect(coverage.audited).toEqual(['crm']);
  });

  it('treats an exclusion as explicit: it passes but is named in the output', () => {
    const coverage = gateCoverage({
      record: { ...measured, apps: [{ ...route('crm /', []), app: 'crm' }] },
      appsOnDisk: ['crm', 'hub'],
      excluded: ['hub'],
    });
    expect(coverage.failures).toEqual([]);
    expect(coverage.exclusions).toEqual([{ app: 'hub', reason: '' }]);
  });

  it('prints the reason an app was excluded, not only that it was', () => {
    const coverage = gateCoverage({
      record: { ...measured, apps: [{ ...route('crm /', []), app: 'crm' }] },
      appsOnDisk: ['crm', 'hub'],
      excluded: [{ app: 'hub', reason: 'not deployed yet: no URL to audit' }],
    });
    expect(coverage.failures).toEqual([]);
    const text = formatCoverage(coverage, { appsOnDisk: ['crm', 'hub'] });
    expect(text).toContain('excluded app: hub');
    expect(text).toContain('not deployed yet: no URL to audit');
  });

  it('fails when every app on disk is excluded, and names the exclusion list', () => {
    // The hole this pins: seven apps on disk, seven exclusions, a green run, and no migrated app
    // ever rendered. A pass by omission is not a pass.
    const coverage = gateCoverage({
      record: measured,
      appsOnDisk: ['crm', 'hub'],
      excluded: [{ app: 'crm', reason: 'not deployed yet: no URL to audit' }, { app: 'hub', reason: 'not deployed yet: no URL to audit' }],
    });
    expect(coverage.audited).toEqual([]);
    expect(coverage.failures).toHaveLength(1);
    expect(coverage.failures[0].app).toBe('*');
    expect(coverage.failures[0].reason).toContain('every app on disk is excluded');
    expect(coverage.failures[0].reason).toContain('crm, hub');
    expect(formatCoverage(coverage, { appsOnDisk: ['crm', 'hub'] })).toContain('FAILED: *');
  });

  it('fails the whole gate when every app is excluded', () => {
    const gate = evaluateGate({
      record: measured,
      appsOnDisk: ['crm'],
      excluded: ['crm'],
    });
    expect(gate.findings).toEqual([]);
    expect(gate.ok).toBe(false);
  });

  it('fails when nothing was audited at all', () => {
    const coverage = gateCoverage({ record: {}, appsOnDisk: [] });
    expect(coverage.failures).toHaveLength(1);
    expect(coverage.failures[0].reason).toContain('no route was audited');
  });

  it('fails the whole gate when coverage fails even with no serious findings', () => {
    const gate = evaluateGate({
      record: { ...measured, apps: [], appsSkipped: [{ app: 'crm', reason: 'no A11Y_APP_URL configured' }] },
      appsOnDisk: ['crm'],
    });
    expect(gate.findings).toEqual([]);
    expect(gate.ok).toBe(false);
    expect(gate.lines.join('\n')).toContain('FAILED: crm');
  });

  it('passes the whole gate on a clean run', () => {
    const gate = evaluateGate({ record: cleanRun, appsOnDisk: ['crm'] });
    expect(gate.ok).toBe(true);
    expect(gate.lines.join('\n')).toContain('1 route(s) across 1 app(s) of 1 on disk');
  });

  it('fails when the spacing pass measured no screen', () => {
    const gate = evaluateGate({ record: { ...cleanRun, spacing: { ...spacing, apps: [] } }, appsOnDisk: ['crm'] });
    expect(gate.ok).toBe(false);
    expect(gate.lines.join('\n')).toContain('the spacing pass measured no screen');
  });

  it('names the app whose sign-in screen lost a region', () => {
    const auth = [{ app: 'crm', path: '/login', found: [], missing: ['auth form'] }];
    const gate = evaluateGate({ record: { ...cleanRun, spacing: { ...spacing, auth } }, appsOnDisk: ['crm'] });
    expect(gate.lines.join('\n')).toContain('crm /login: auth form present = missing');
  });
});

describe('the sign-in screen', () => {
  it('fails the gate on a finding, because it is a screen every user passes through', () => {
    const apps = [{ ...route('crm /login', [violation('label', 'critical')]), app: 'crm', signedOut: true }];
    const gate = evaluateGate({ record: record({ apps }), appsOnDisk: ['crm'] });
    expect(gate.ok).toBe(false);
    expect(gate.lines.join('\n')).toContain('critical: label on "crm /login"');
  });
});

describe('coverage detail for signed-out screens', () => {
  it('says when an app was covered by its sign-in screen and not by an authenticated route', () => {
    const coverage = gateCoverage({
      record: record({
        apps: [
          { app: 'crm-sales', path: '/login', signedOut: true },
          { app: 'commercial-hub', path: '/login', signedOut: true },
          { app: 'commercial-hub', path: '/proposals', signedOut: false },
        ],
      }),
      appsOnDisk: ['crm-sales', 'commercial-hub'],
      excluded: [],
    });
    const text = formatCoverage(coverage, { appsOnDisk: ['crm-sales', 'commercial-hub'] });
    expect(text).toContain('audited app: crm-sales - no authenticated route, signed-out /login');
    expect(text).toContain('audited app: commercial-hub - 1 authenticated route(s), signed-out /login');
  });
});

describe('A11Y_APP_EXCLUDE', () => {
  it('parses bare names and name=reason entries', () => {
    expect(parseExclusions('crm-sales, market-research=not deployed yet: no URL to audit')).toEqual([
      { app: 'crm-sales', reason: '' },
      { app: 'market-research', reason: 'not deployed yet: no URL to audit' },
    ]);
  });

  it('parses an empty or missing value as no exclusions', () => {
    expect(parseExclusions(undefined)).toEqual([]);
    expect(parseExclusions(' , ')).toEqual([]);
  });
});

/**
 * The failure this pins: the audit went red on main because seven apps sat on disk with no URL and
 * no exclusion, so the coverage gate failed and said so seven times. That was the gate working, but
 * the fix has to be a visible decision per app rather than a blanket disable, and a new app must not
 * be able to break main by existing.
 */
/**
 * The value of a folded block scalar, read up to the line where its indentation ends.
 *
 * A folded scalar joins its lines with spaces, so the block is the run of lines indented deeper than
 * the key. Matching a fixed number of spaces instead runs past the end of the block: a final entry
 * written as `venture-studio=` with no reason would swallow the next setting, and the reason check
 * would pass on a line that is not a reason at all.
 */
function foldedBlock(text: string, key: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => new RegExp(`^\\s*${key}:\\s*>[-+]?\\s*$`).test(line));
  if (start === -1) return '';
  const body = lines.slice(start + 1);
  const indentOf = (line: string) => line.match(/^ */)?.[0].length ?? 0;
  const first = body.find((line) => line.trim() !== '');
  if (!first) return '';
  const indent = indentOf(first);
  const kept: string[] = [];
  for (const line of body) {
    if (line.trim() === '') continue;
    if (indentOf(line) < indent) break;
    kept.push(line.trim());
  }
  return kept.join(' ').trim();
}

describe('the a11y workflow accounts for every app on disk', () => {
  // CRLF checkouts (Windows) must read like the LF ones in CI: the block regex anchors on `\n`.
  const workflow = readFileSync(path.resolve(process.cwd(), '.github/workflows/a11y-browser.yml'), 'utf8')
    .replace(/\r\n/g, '\n');
  const appsOnDisk = readdirSync(path.resolve(process.cwd(), 'apps'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  // A folded block scalar joins its lines with spaces, which is what the workflow sets here.
  const excluded = parseExclusions(foldedBlock(workflow, 'A11Y_APP_EXCLUDE'));

  it('finds the apps, and reads the exclusion list when the workflow still has one', () => {
    expect(appsOnDisk.length).toBeGreaterThan(0);
    // The block is optional. When every app is served and audited there is nothing left to
    // exclude, and requiring a non-empty list would fail the better state rather than protect it.
    // What still has to hold is checked below: every app is wired or named, and every named
    // exclusion carries a reason.
    expect(Array.isArray(excluded)).toBe(true);
  });

  it('gives every exclusion a reason, so the run says why the app was not audited', () => {
    for (const entry of excluded) expect(entry.reason, `${entry.app} has no reason`).not.toBe('');
  });

  it('stops the exclusion block where its indentation ends, so the next setting is not read as a reason', () => {
    // The failure this pins: with `venture-studio=` left without a reason, a fixed-width match ran
    // past the block and took the next YAML setting as that entry's reason, so the reason check
    // passed on a line that is a setting rather than a reason.
    const fixture = [
      'env:',
      '  A11Y_APP_EXCLUDE: >-',
      '          crm-sales=not deployed yet,',
      '          venture-studio=',
      '  A11Y_APP_URL_COMMERCIAL_HUB: https://commercial-hub.example.test',
      '',
    ].join('\n');

    expect(foldedBlock(fixture, 'A11Y_APP_EXCLUDE')).toBe('crm-sales=not deployed yet, venture-studio=');
    expect(parseExclusions(foldedBlock(fixture, 'A11Y_APP_EXCLUDE'))).toEqual([
      { app: 'crm-sales', reason: 'not deployed yet' },
      { app: 'venture-studio', reason: '' },
    ]);
  });

  it('audits at least one app, so the exclusion list cannot cover the tree', () => {
    // The gate's own rule, checked against the file that configures the job: a URL for an app is
    // only wiring when it is a setting, not when a comment mentions it, so comments are stripped
    // before the match. If every app on disk is excluded, this fails with the app names, which is
    // exactly the state that let the audit stay green over seven unaudited apps.
    const settings = workflow
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    const audited = appsOnDisk.filter((app) => {
      const slug = app.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
      return settings.includes(`A11Y_APP_URL_${slug}`) && !excluded.some((entry) => entry.app === app);
    });
    expect(
      audited.length,
      `no app is audited: ${appsOnDisk.join(', ')} are all excluded`,
    ).toBeGreaterThan(0);
  });

  it('either wires a URL for each app on disk or names it in the exclusion list', () => {
    const names = excluded.map((entry) => entry.app);
    for (const app of appsOnDisk) {
      const slug = app.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
      const wired = workflow.includes(`A11Y_APP_URL_${slug}`);
      expect(wired || names.includes(app), `${app} is neither given an A11Y_APP_URL_${slug} nor named in A11Y_APP_EXCLUDE`).toBe(true);
    }
  });
});
