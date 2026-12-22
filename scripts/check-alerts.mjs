#!/usr/bin/env node
/**
 * Evaluate the alert rules against the metrics a running app exposes.
 *
 * This is the alerting mechanism: the rules are data (ops/alerts.json), the evaluation is one file,
 * and the exit code is the signal. Anything that can run a command on a timer - cron, a GitHub
 * Actions schedule, a monitoring agent - can run this and page on a non-zero exit.
 *
 *   node scripts/check-alerts.mjs                       # reads http://127.0.0.1:3000/api/metrics
 *   METRICS_URL=... METRICS_TOKEN=... node scripts/check-alerts.mjs
 *   node scripts/check-alerts.mjs --metrics-file /tmp/metrics.txt
 *
 * Supported expressions, which is all the rules use:
 *   rate(<counter>{labels}) > N          per second, over the window, from a scrape delta
 *   <counter>{labels} > N                the value itself
 *   histogram_quantile(0.95, ...) > N    p95 from the histogram buckets
 *
 * The "rate" rules need two scrapes to have a delta, so this script keeps the previous scrape in a
 * state file (default /tmp/alert-state.json) and reports "pending" on the first run rather than
 * pretending a rate it cannot know.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const METRICS_URL = process.env.METRICS_URL ?? 'http://127.0.0.1:3000/api/metrics';
const METRICS_TOKEN = process.env.METRICS_TOKEN ?? '';
const STATE_FILE = arg('state', '/tmp/alert-state.json');
const RULES_FILE = arg('rules', 'ops/alerts.json');
const METRICS_FILE = arg('metrics-file', null);

/** Parse the Prometheus text format into { metricName -> [{labels, value}] }. */
function parseMetrics(text) {
  const series = {};
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})?\s+([\d.eE+-]+)$/.exec(line.trim());
    if (!match) continue;
    const [, name, rawLabels, rawValue] = match;
    const labels = {};
    if (rawLabels) {
      for (const part of rawLabels.slice(1, -1).matchAll(/(\w+)="([^"]*)"/g)) labels[part[1]] = part[2];
    }
    (series[name] ??= []).push({ labels, value: Number(rawValue) });
  }
  return series;
}

function matches(labels, wanted) {
  return Object.entries(wanted).every(([key, value]) => labels[key] === value);
}

function parseSelector(selector) {
  const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?$/.exec(selector.trim());
  if (!match) return null;
  const labels = {};
  if (match[2]) for (const part of match[2].matchAll(/(\w+)="([^"]*)"/g)) labels[part[1]] = part[2];
  return { name: match[1], labels };
}

function sumSeries(series, selector) {
  const parsed = parseSelector(selector);
  if (!parsed) return 0;
  return (series[parsed.name] ?? [])
    .filter((entry) => matches(entry.labels, parsed.labels))
    .reduce((total, entry) => total + entry.value, 0);
}

function quantile(series, selector, q) {
  const parsed = parseSelector(selector);
  if (!parsed) return 0;
  const buckets = (series[parsed.name] ?? [])
    .filter((entry) => matches(entry.labels, parsed.labels) && entry.labels.le !== undefined)
    .map((entry) => ({ le: entry.labels.le === '+Inf' ? Infinity : Number(entry.labels.le), value: entry.value }))
    .sort((a, b) => a.le - b.le);
  if (buckets.length === 0) return 0;
  const total = buckets[buckets.length - 1].value;
  if (total === 0) return 0;
  const target = q * total;
  for (let index = 0; index < buckets.length; index += 1) {
    if (buckets[index].value >= target) {
      const previous = index === 0 ? { le: 0, value: 0 } : buckets[index - 1];
      const span = buckets[index].le - previous.le;
      const within = buckets[index].value - previous.value;
      if (within === 0) return buckets[index].le;
      return previous.le + span * ((target - previous.value) / within);
    }
  }
  return buckets[buckets.length - 1].le;
}

async function readMetrics() {
  if (METRICS_FILE) return readFileSync(METRICS_FILE, 'utf8');
  const headers = METRICS_TOKEN ? { Authorization: `Bearer ${METRICS_TOKEN}` } : {};
  const response = await fetch(METRICS_URL, { headers });
  if (!response.ok) throw new Error(`metrics endpoint answered ${response.status}`);
  return response.text();
}

async function main() {
  const rules = JSON.parse(readFileSync(RULES_FILE, 'utf8')).rules;
  if (!Array.isArray(rules) || rules.length === 0) {
    throw new Error(`alert rules scope is empty: ${RULES_FILE} contains no rules`);
  }
  const text = await readMetrics();
  const series = parseMetrics(text);
  const now = Date.now();
  const previous = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : null;
  const windowMs = (rule) => {
    const match = /^(\d+)m$/.exec(rule.window ?? '5m');
    return match ? Number(match[1]) * 60_000 : 300_000;
  };

  const results = [];
  for (const rule of rules) {
    const rateRule = /^rate\((.*)\)\s*>\s*([\d.]+)$/.exec(rule.expr);
    const directRule = /^([^{]+(?:\{[^}]*\})?)\s*>\s*([\d.]+)$/.exec(rule.expr);
    const quantileRule = /^histogram_quantile\(([\d.]+),\s*rate\((.*)\)\)\s*>\s*([\d.]+)$/.exec(rule.expr);

    if (quantileRule) {
      const value = quantile(series, quantileRule[2].replace(/\[[^\]]*\]$/, ''), Number(quantileRule[1]));
      const threshold = Number(quantileRule[3]);
      results.push({ rule: rule.name, value: Number(value.toFixed(3)), threshold, firing: value > threshold, state: value > threshold ? 'firing' : 'ok' });
      continue;
    }
    if (rateRule) {
      const selector = rateRule[1].replace(/\[[^\]]*\]$/, '');
      const threshold = Number(rateRule[2]);
      const current = sumSeries(series, selector);
      if (!previous) {
        results.push({ rule: rule.name, value: null, threshold, firing: false, state: 'pending', note: 'first scrape; a rate needs two' });
        continue;
      }
      const elapsedSeconds = (now - previous.at) / 1000;
      if (elapsedSeconds * 1000 > windowMs(rule) * 2) {
        results.push({ rule: rule.name, value: null, threshold, firing: false, state: 'pending', note: 'previous scrape is outside the window' });
        continue;
      }
      const before = sumSeries(previous.series, selector);
      const rate = Math.max(0, (current - before) / Math.max(1, elapsedSeconds));
      results.push({ rule: rule.name, value: Number(rate.toFixed(4)), threshold, firing: rate > threshold, state: rate > threshold ? 'firing' : 'ok' });
      continue;
    }
    if (directRule) {
      const value = sumSeries(series, directRule[1]);
      const threshold = Number(directRule[2]);
      results.push({ rule: rule.name, value, threshold, firing: value > threshold, state: value > threshold ? 'firing' : 'ok' });
      continue;
    }
    results.push({ rule: rule.name, value: null, threshold: null, firing: false, state: 'unparsed', note: rule.expr });
  }

  writeFileSync(STATE_FILE, JSON.stringify({ at: now, series }));

  for (const result of results) {
    const rule = rules.find((entry) => entry.name === result.rule);
    const label = result.state === 'firing' ? 'FIRING' : result.state === 'ok' ? 'ok    ' : 'pending';
    console.log(
      `${label} ${result.rule}${result.value === null ? '' : ` = ${result.value} (threshold ${result.threshold})`}${result.note ? ` — ${result.note}` : ''}`,
    );
    if (result.firing) {
      console.log(`       ${rule.severity}: ${rule.summary}`);
      console.log(`       runbook: ${rule.runbook}`);
    }
  }

  const firing = results.filter((result) => result.firing).length;
  console.log(JSON.stringify({ rules: results.length, firing }, null, 2));
  process.exit(firing > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
