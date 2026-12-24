/**
 * The gate: which findings fail the audit job, and which only get reported.
 *
 * A gate that reports everything and fails nothing is not a gate - the audit went green while
 * carrying serious violations on public pages, and nobody reads an artifact on a green run.
 * A gate that fails on everything is also not a gate: the legacy app carries unnamed controls and
 * undersized targets that would keep it red for weeks, and the job would be switched off.
 *
 * So the line is drawn at axe's own severity, and only there:
 *
 *   serious, critical  -> fail the job
 *   moderate, minor    -> reported in the artifact, do not fail
 *   unnamed controls   -> reported, do not fail
 *   small targets      -> reported, do not fail
 *   translation leaks  -> reported, do not fail
 *
 * Only routes the run actually audited are counted. An app with no base URL configured is skipped
 * before it is recorded, so it contributes nothing: a route nobody opened cannot fail the gate.
 */

import { readdirSync } from 'node:fs';
import path from 'node:path';

const FAILING_IMPACTS = new Set(['serious', 'critical']);

/** The apps on disk. Read here, so the gate does not depend on the audit's own app discovery. */
export function readAppsOnDisk(root = process.cwd()) {
  try {
    return readdirSync(path.join(root, 'apps'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/**
 * The audited routes. `appsSkipped` is deliberately absent: a skipped app is not evidence.
 *
 * The sign-in screen is in here on purpose. It is audited signed out, before a session exists, and
 * `summarize()` in the audit has always counted it; leaving it out of the gate meant a serious
 * finding on the one screen every user has to pass through was reported and could never fail the
 * job.
 */
function auditedRoutes(record) {
  return [
    ...(record.publicRoutes ?? []),
    ...(record.routes ?? []),
    ...(record.apps ?? []),
    ...(record.login ? [{ name: 'Login', path: '/', ...record.login }] : []),
  ];
}

/**
 * Parse A11Y_APP_EXCLUDE into app names with the reason each one is excluded.
 *
 * The value is a comma-separated list; an entry is either `name` or `name=reason`. The reason is
 * what a reader sees in the run output, so an exclusion says why it exists instead of only that it
 * does. A bare name still parses, so an exclusion without a reason stays possible; it just prints
 * without one.
 *
 * @param {string | undefined} raw
 * @returns {{ app: string, reason: string }[]}
 */
export function parseExclusions(raw) {
  return (raw ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const at = entry.indexOf('=');
      if (at === -1) return { app: entry, reason: '' };
      return { app: entry.slice(0, at).trim(), reason: entry.slice(at + 1).trim() };
    })
    .filter((entry) => entry.app);
}

/** Accept either a bare name or a `{ app, reason }` entry, so callers can pass what they have. */
function normalizeExclusions(excluded) {
  return excluded.map((entry) => (typeof entry === 'string' ? { app: entry, reason: '' } : entry));
}


/**
 * The spacing scale, checked against what the browser applied.
 *
 * The audit measures the computed padding and margin of every shell region, card and action row.
 * This turns those measurements into findings: a value outside 4/8/12/16/24/32 is one, and so is a
 * region the measurement did not find, because a check that reads an empty set passes over nothing
 * and reads exactly like a clean run.
 */
export function spacingFindings(record) {
  const spacing = record.spacing;
  if (!spacing) {
    return [{ where: 'the record', region: 'spacing', property: 'measurement', value: null, message: 'no spacing measurements in the record: the audit did not run the spacing pass' }];
  }
  const pages = [
    { where: 'the sign-in screen', page: spacing.auth },
    { where: 'the legacy app', page: spacing.legacy },
    ...(spacing.apps ?? []).map((entry) => ({ where: `${entry.app} ${entry.path}`, page: entry })),
  ];
  const findings = [];
  // A region marked optional may be absent from a page, but a run that never found it anywhere is
  // a selector that matches nothing, which is the failure this check exists to avoid.
  const optionalSeen = new Set();
  for (const { where, page } of pages) {
    if (!page) continue;
    for (const region of page.missing ?? []) {
      findings.push({ where, region, property: 'present', value: null, message: 'not found on the page, so nothing was measured for it' });
    }
    for (const entry of page.found ?? []) {
      if (entry.optional) optionalSeen.add(entry.region);
      for (const off of entry.offScale ?? []) {
        findings.push({ where, region: entry.region, property: off.property, value: off.value, message: 'off the spacing scale' });
      }
    }
  }
  const optionalRegions = new Set(
    (spacing.targets ?? []).filter((target) => target.optional).map((target) => target.region),
  );
  for (const region of optionalRegions) {
    if (optionalSeen.has(region)) continue;
    findings.push({ where: 'the whole run', region, property: 'present', value: null, message: 'no page had it, so the selector matches nothing' });
  }
  return findings;
}

/** The failure text for the spacing findings. */
export function formatSpacingFailure(findings) {
  const lines = [`spacing gate: ${findings.length} value(s) off the 4/8/12/16/24/32 scale`];
  for (const finding of findings) {
    const measured = finding.value === null ? 'missing' : `${finding.value}px`;
    lines.push(`  ${finding.where}: ${finding.region} ${finding.property} = ${measured} - ${finding.message}`);
  }
  lines.push('Every shell region, card and action row is built from packages/design-tokens/tokens.css.');
  return lines.join('\n');
}

/** Every serious or critical axe finding, with the route and the rule that carries it. */
export function gateFindings(record) {
  const findings = [];
  for (const route of auditedRoutes(record)) {
    for (const violation of route.axe?.violations ?? []) {
      if (!FAILING_IMPACTS.has(violation.impact)) continue;
      findings.push({
        route: route.name,
        path: route.path,
        rule: violation.id,
        impact: violation.impact,
        nodes: (violation.nodes ?? []).length,
        help: violation.help ?? '',
      });
    }
  }
  return findings;
}

/** The failure text, one line per finding, so the next person knows what to fix. */
export function formatGateFailure(findings) {
  const lines = [`a11y gate: ${findings.length} serious or critical axe finding(s)`];
  for (const finding of findings) {
    lines.push(`  ${finding.impact}: ${finding.rule} on "${finding.route}" (${finding.path}) - ${finding.nodes} node(s)`);
  }
  lines.push('moderate and minor findings, unnamed controls and small targets stay in the artifact and do not fail the job.');
  return lines.join('\n');
}

/**
 * Coverage: the hole a reviewer found on #245.
 *
 * The findings gate alone can pass on a run that audited nothing - every app skipped, or a record
 * that failed to parse into an empty list, reads exactly like a clean run. So the gate has a second
 * question: was the set of routes this run was supposed to cover actually covered?
 *
 * The rules, in order:
 *
 *   * No app has been extracted (`apps/` is empty or absent): the legacy routes are the coverage,
 *     and the run says so in one line. This is not a pass by omission, it is the current tree.
 *   * An app exists and was audited: counted.
 *   * An app exists and is listed in A11Y_APP_EXCLUDE: an explicit exclusion. It is named in the
 *     output and does not fail the run - an exclusion nobody can see is how a gate rots.
 *   * An app exists, is not excluded, and was not audited: the run fails, naming the app and the
 *     reason it recorded. A required app cannot be skipped into a green run.
 *   * Apps exist and none was audited at all: the run fails, even when every one of them is
 *     excluded. An exclusion list that covers the whole tree reads like a clean run and proves
 *     nothing, so it is a failure that names the list rather than a pass by omission.
 *   * Nothing was audited at all - no legacy route, no app: the run fails. An empty result is a
 *     broken run, not a clean one.
 */
/**
 * @param {{ record: any, appsOnDisk?: string[], excluded?: (string | { app: string, reason: string })[] }} input
 */
export function gateCoverage({ record, appsOnDisk = [], excluded = [] }) {
  const audited = (record.apps ?? []).map((entry) => entry.app);
  /**
   * What was actually opened per app. A sign-in screen is a real screen and worth auditing, but it
   * is not coverage of the application behind it, so the summary says which it was instead of
   * letting "1 app audited" stand for either.
   */
  const auditedDetail = [];
  for (const entry of record.apps ?? []) {
    const found = auditedDetail.find((item) => item.app === entry.app);
    const bucket = found ?? { app: entry.app, authenticated: 0, signedOut: [] };
    if (!found) auditedDetail.push(bucket);
    if (entry.signedOut) bucket.signedOut.push(entry.path);
    else bucket.authenticated += 1;
  }
  const auditedSet = new Set(audited);
  const skipped = record.appsSkipped ?? [];
  const routeFailures = record.appsRouteFailures ?? [];
  const routeFailureApps = new Set(routeFailures.map((item) => item.app));
  const exclusionEntries = normalizeExclusions(excluded);
  const excludedNames = exclusionEntries.map((entry) => entry.app);
  /** @type {{ app: string, reason: string }[]} */
  const failures = routeFailures.map((item) => ({
    app: `${item.app} ${item.path}`,
    reason: `${item.reason}${item.finalUrl ? ` (final URL: ${item.finalUrl})` : ''}`,
  }));
  /** @type {{ app: string, reason: string }[]} */
  const exclusions = [];

  const legacy = (record.publicRoutes ?? []).length + (record.routes ?? []).length;
  if (legacy === 0 && audited.length === 0) {
    failures.push({
      app: '*',
      reason: 'no route was audited: the record has no legacy route and no app route, which is a broken run, not a clean one',
    });
    return { failures, exclusions, legacy, audited, auditedDetail };
  }

  if (appsOnDisk.length === 0) {
    return { failures, exclusions, legacy, audited, auditedDetail };
  }

  for (const name of appsOnDisk) {
    if (auditedSet.has(name) || routeFailureApps.has(name)) continue;
    if (excludedNames.includes(name)) {
      exclusions.push(exclusionEntries.find((entry) => entry.app === name) ?? { app: name, reason: '' });
      continue;
    }
    const reason = skipped.find((item) => item.app === name)?.reason ?? 'not present in the audit record';
    failures.push({ app: name, reason });
  }

  // A run that opens no app is the hole this gate exists to close. An exclusion list that names
  // every app on disk reads exactly like a clean run: the legacy routes pass, each app is
  // "explicitly excluded", and nothing on the migrated journeys was ever rendered. So when apps
  // exist on disk and none was audited, the run fails, whether they were excluded or simply not
  // opened. An exclusion stays allowed; covering the whole tree with them does not.
  if (audited.length === 0 && failures.length === 0) {
    failures.push({
      app: '*',
      reason:
        `no app was audited: every app on disk is excluded (A11Y_APP_EXCLUDE: ${appsOnDisk.join(', ')}). ` +
        'Name at least one app to audit; an exclusion list that covers the tree protects nothing',
    });
  }

  return { failures, exclusions, legacy, audited, auditedDetail };
}

/**
 * The coverage text: what was covered, what was excluded on purpose, and what failed.
 *
 * @param {{ failures: { app: string, reason: string }[], exclusions: { app: string, reason: string }[], legacy: number, audited: string[] }} coverage
 * @param {{ appsOnDisk?: string[] }} [options]
 */
export function formatCoverage({ failures, exclusions, legacy, audited, auditedDetail = [] }, { appsOnDisk = [] } = {}) {
  const lines = [];
  lines.push(
    `a11y coverage: ${legacy} legacy route(s), ${audited.length} app route(s) across ${new Set(audited).size} app(s)` +
      (appsOnDisk.length ? ` of ${appsOnDisk.length} app(s) on disk` : '; no app has been extracted'),
  );
  for (const item of auditedDetail) {
    const signedOut = item.signedOut.length ? `signed-out ${item.signedOut.join(', ')}` : '';
    const authenticated = item.authenticated ? `${item.authenticated} authenticated route(s)` : 'no authenticated route';
    lines.push(`  audited app: ${item.app} - ${[authenticated, signedOut].filter(Boolean).join(', ')}`);
  }
  for (const entry of exclusions) {
    lines.push(`  excluded app: ${entry.app}${entry.reason ? ` - ${entry.reason}` : ''} (A11Y_APP_EXCLUDE)`);
  }
  for (const failure of failures) lines.push(`  FAILED: ${failure.app} - ${failure.reason}`);
  return lines.join('\n');
}

/**
 * One call for the script: the findings gate plus the coverage gate.
 *
 * @param {{ record: any, appsOnDisk?: string[], excluded?: (string | { app: string, reason: string })[] }} input
 */
export function evaluateGate({ record, appsOnDisk, excluded = [] }) {
  const apps = appsOnDisk ?? readAppsOnDisk();
  const findings = gateFindings(record);
  const spacing = spacingFindings(record);
  const coverage = gateCoverage({ record, appsOnDisk: apps, excluded });
  const ok = findings.length === 0 && spacing.length === 0 && coverage.failures.length === 0;
  const lines = [formatCoverage(coverage, { appsOnDisk: apps })];
  if (findings.length) lines.push(formatGateFailure(findings));
  if (spacing.length) lines.push(formatSpacingFailure(spacing));
  return { ok, findings, spacing, coverage, lines };
}
