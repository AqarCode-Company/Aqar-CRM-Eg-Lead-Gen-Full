/**
 * Process metrics, in the Prometheus text format.
 *
 * The point is to answer "is it healthy right now" without reading a log. Four things are counted
 * because they are the paths where a customer notices a problem first: the API actions (how many, how
 * slow, how many failed), authentication failures, database errors, and the readiness check itself.
 *
 * Deliberately small and dependency-free: one process, one registry, no client library. It is a
 * counter and histogram registry, not an APM. When the numbers need to survive a restart or span
 * instances, the exposition format is what a scraper already understands, so the registry can be
 * replaced without changing the alert rules.
 *
 * Cardinality is bounded on purpose: labels are the action name (a fixed list) and a status class,
 * never a user id, a workspace id or a path parameter.
 */

export type Labels = Record<string, string>;

interface CounterEntry {
  name: string;
  help: string;
  labels: Labels;
  value: number;
}

const HISTOGRAM_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

interface HistogramEntry {
  name: string;
  help: string;
  labels: Labels;
  buckets: number[];
  counts: number[];
  sum: number;
  count: number;
}

const counters = new Map<string, CounterEntry>();
const histograms = new Map<string, HistogramEntry>();

const HELP: Record<string, string> = {
  crm_api_requests_total: 'API actions handled, by action and status class.',
  crm_api_duration_seconds: 'Time to handle an API action, by action.',
  crm_auth_failures_total: 'Requests refused before reaching an action, by reason.',
  crm_db_errors_total: 'Database failures, by action.',
  crm_ready_checks_total: 'Readiness checks, by outcome.',
  crm_ready_duration_seconds: 'Time to answer a readiness check.',
  crm_email_sends_total: 'Outbound email attempts, by outcome.',
  crm_webhook_events_total: 'Webhook deliveries received, by source and outcome.',
};

function labelKey(labels: Labels): string {
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}="${labels[key]}"`)
    .join(',');
}

export function increment(name: string, labels: Labels = {}, by = 1): void {
  const key = `${name}{${labelKey(labels)}}`;
  const existing = counters.get(key);
  if (existing) {
    existing.value += by;
    return;
  }
  counters.set(key, { name, help: HELP[name] ?? name, labels, value: by });
}

export function observe(name: string, seconds: number, labels: Labels = {}): void {
  const key = `${name}{${labelKey(labels)}}`;
  let entry = histograms.get(key);
  if (!entry) {
    entry = {
      name,
      help: HELP[name] ?? name,
      labels,
      buckets: HISTOGRAM_BUCKETS,
      counts: HISTOGRAM_BUCKETS.map(() => 0),
      sum: 0,
      count: 0,
    };
    histograms.set(key, entry);
  }
  entry.sum += seconds;
  entry.count += 1;
  for (let index = 0; index < entry.buckets.length; index += 1) {
    if (seconds <= entry.buckets[index]) entry.counts[index] += 1;
  }
}

/** The status class, so the label set stays small and stable. */
export function statusClass(status: number): string {
  if (status >= 500) return '5xx';
  if (status >= 400) return '4xx';
  if (status >= 300) return '3xx';
  return '2xx';
}

/** Prometheus text exposition. */
export function renderPrometheus(): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const entry of counters.values()) {
    if (!seen.has(entry.name)) {
      lines.push(`# HELP ${entry.name} ${entry.help}`);
      lines.push(`# TYPE ${entry.name} counter`);
      seen.add(entry.name);
    }
    const labels = labelKey(entry.labels);
    lines.push(`${entry.name}${labels ? `{${labels}}` : ''} ${entry.value}`);
  }
  for (const entry of histograms.values()) {
    const typeName = entry.name;
    if (!seen.has(typeName)) {
      lines.push(`# HELP ${typeName} ${entry.help}`);
      lines.push(`# TYPE ${typeName} histogram`);
      seen.add(typeName);
    }
    for (let index = 0; index < entry.buckets.length; index += 1) {
      const labels = labelKey({ ...entry.labels, le: String(entry.buckets[index]) });
      lines.push(`${entry.name}_bucket{${labels}} ${entry.counts[index]}`);
    }
    lines.push(`${entry.name}_bucket{${labelKey({ ...entry.labels, le: '+Inf' })}} ${entry.count}`);
    const labels = labelKey(entry.labels);
    lines.push(`${entry.name}_sum${labels ? `{${labels}}` : ''} ${entry.sum}`);
    lines.push(`${entry.name}_count${labels ? `{${labels}}` : ''} ${entry.count}`);
  }
  return `${lines.join('\n')}\n`;
}

/** A plain snapshot, for the alert evaluator and for tests. */
export function snapshot(): {
  counters: Array<{ name: string; labels: Labels; value: number }>;
  histograms: Array<{ name: string; labels: Labels; count: number; sum: number; buckets: number[]; counts: number[] }>;
} {
  return {
    counters: [...counters.values()].map(({ name, labels, value }) => ({ name, labels, value })),
    histograms: [...histograms.values()].map(({ name, labels, count, sum, buckets, counts }) => ({
      name,
      labels,
      count,
      sum,
      buckets,
      counts,
    })),
  };
}

/** Tests only: a clean registry between cases. */
export function resetMetrics(): void {
  counters.clear();
  histograms.clear();
}
