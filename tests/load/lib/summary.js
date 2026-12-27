/**
 * What a run leaves behind.
 *
 * k6 calls `handleSummary(data)` once at the end with every metric and every threshold result. This
 * turns that into one JSON record per run plus a short table on stdout, which is the whole reporting
 * shape: a record a later run can be compared to, and a table a person can read without opening it.
 *
 * The record is deliberately small and stable. It carries the budget numbers that were enforced, the
 * measured values, the threshold verdicts, and the run's shape - never a response body and never a
 * token, because a run record is committed next to the baseline it becomes.
 */
import { BASE_URL, THINK_SECONDS } from './session.js';
import { peakUsers, testType } from './shape.js';

function number(value, digits = 2) {
  return typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
}

/** The trend and rate metrics this harness records, keyed by the tag they were collected under. */
function journeyMetrics(data, journey) {
  const duration = data.metrics[`http_req_duration{journey:${journey}}`];
  const failed = data.metrics[`http_req_failed{journey:${journey}}`];
  const iterations = data.metrics.iterations;
  const values = duration?.values ?? {};
  return {
    requests: number(duration?.values?.count ?? null, 0),
    duration_ms: {
      avg: number(values.avg),
      p50: number(values['p(50)'] ?? values.med),
      p90: number(values['p(90)']),
      p95: number(values['p(95)']),
      p99: number(values['p(99)']),
      max: number(values.max),
    },
    error_rate: number(failed?.values?.rate),
    iterations: number(iterations?.values?.count ?? null, 0),
  };
}

function thresholdVerdicts(data, journey) {
  const out = {};
  for (const [name, metric] of Object.entries(data.metrics)) {
    const belongs = name === 'checks' || name.includes(`journey:${journey}`);
    if (!belongs || !metric.thresholds) continue;
    for (const [expression, result] of Object.entries(metric.thresholds)) {
      out[`${name} ${expression}`] = Boolean(result.ok);
    }
  }
  return out;
}

export function summarize(data, journey) {
  const verdicts = thresholdVerdicts(data, journey);
  return {
    journey,
    test_type: testType(),
    target: BASE_URL,
    finished_at: new Date().toISOString(),
    shape: { peak_vus: peakUsers(), think_seconds: THINK_SECONDS },
    measured: journeyMetrics(data, journey),
    thresholds: verdicts,
    passed: Object.values(verdicts).every(Boolean),
  };
}

function render(record) {
  const d = record.measured.duration_ms;
  const lines = [
    '',
    `journey   ${record.journey}  (${record.test_type} against ${record.target})`,
    `shape     peak ${record.shape.peak_vus} VUs, think time ${record.shape.think_seconds}s`,
    `requests  ${record.measured.requests}   iterations ${record.measured.iterations}`,
    `latency   p50 ${d.p50 ?? '-'} ms   p95 ${d.p95 ?? '-'} ms   p99 ${d.p99 ?? '-'} ms   max ${d.max ?? '-'} ms`,
    `errors    ${record.measured.error_rate === null ? '-' : (record.measured.error_rate * 100).toFixed(3) + '%'}`,
    '',
    'thresholds',
  ];
  for (const [name, ok] of Object.entries(record.thresholds)) {
    lines.push(`  ${ok ? 'pass' : 'FAIL'}  ${name}`);
  }
  lines.push('', record.passed ? 'result    passed' : 'result    FAILED', '');
  return `${lines.join('\n')}\n`;
}

/**
 * The handleSummary body every journey reuses. k6 writes the returned map to files and prints the
 * `stdout` entry, so one call produces both the record and the table.
 */
export function handleSummaryFor(data, journey) {
  const record = summarize(data, journey);
  const path = `tests/load/results/${record.test_type}-${journey}.json`;
  return {
    [path]: JSON.stringify(record, null, 2),
    stdout: render(record),
  };
}
