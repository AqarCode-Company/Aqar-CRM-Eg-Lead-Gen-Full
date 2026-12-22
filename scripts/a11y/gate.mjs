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

const FAILING_IMPACTS = new Set(['serious', 'critical']);

/** The audited routes. `appsSkipped` is deliberately absent: a skipped app is not evidence. */
function auditedRoutes(record) {
  return [...(record.publicRoutes ?? []), ...(record.routes ?? []), ...(record.apps ?? [])];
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
