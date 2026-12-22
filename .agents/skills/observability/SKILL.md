---
name: observability
description: Record what this service already exposes - health, readiness, the Prometheus metrics endpoint, the alert rules and the cron job - and add a signal to a request path without leaking data or inventing a second scheme.
---
# Observability

## Purpose and scope

Owns what the service tells you about itself: the health, readiness and metrics endpoints, the metric vocabulary, the alert rules, and what an agent adds when it touches a request path. It does not own deployment (`devops-vercel`), database monitoring detail (`database-operations`), or the security review of what may be logged (`security-review`).

## When to activate

- Touching a request path, a handler, a provider call, a webhook or the cron job.
- Adding a new failure mode, a new endpoint, or a new external dependency.
- A production question of the form "how would we know this broke".
- Changing what `/api/health`, `/api/ready` or `/api/metrics` return.
- Adding or editing a rule in `ops/alerts.json`.

## Current state

Every claim here is in the tree; re-read it before extending it.

- **`/api/health`** returns a static body. It answers "is the process alive", not "can it serve".
- **`/api/ready`** performs a bounded dependency check, records `crm_ready_duration_seconds` and `crm_ready_checks_total{outcome}`, and answers 200 or 503. Its response deliberately says only which dependency answered - never a host, a driver message or a stack.
- **`/api/metrics`** renders Prometheus text. It requires `METRICS_TOKEN` as a bearer token when that variable is set, and otherwise allows only a loopback caller. Without either it returns 401. It is never public.
- **The metric vocabulary is `crm_`-prefixed**: `crm_api_requests_total`, `crm_api_duration_seconds` (a histogram with `_bucket`, `_count`, `_sum`), `crm_auth_failures_total`, `crm_db_errors_total`, `crm_email_sends_total`, `crm_rate_limited_total`, `crm_ready_checks_total`, `crm_ready_duration_seconds`, `crm_webhook_events_total`. Counters end in `_total`, durations in `_seconds`.
- **Alerts are data.** `ops/alerts.json` holds the rules, `scripts/check-alerts.mjs` evaluates them against `/api/metrics` (or `--metrics-file`), and the exit code is the signal, so any timer can page on it.
- **One scheduled job** is guarded by `CRON_SECRET` (`api/cron/social.ts`): Vercel sends it as a bearer token and any other scheduler uses the same header.
- **Logging is deliberately thin.** A failure logs a generic message, for example "Firebase ID token verification is unavailable." with no token, email, workspace or driver text. That restraint is the standard to keep, not a gap to fill with verbose logs.

## Required investigation

1. What does the endpoint or path already record? Read `server.ts` for the three endpoints and the handler for the metrics you are near.
2. Which existing metric answers the question you are about to add? Reuse it before inventing one; a second metric for the same thing splits the graph.
3. What is the failure you want visible, and what would an operator do with it? A signal with no action is noise.
4. Does the label carry user data? A workspace id, an email, a route with an id in it, or a provider payload does not belong in a metric label.
5. Which timer would evaluate a new alert, and does the rule live in `ops/alerts.json` rather than in code?

## Engineering principles

- **Three questions, three endpoints.** Alive is health, able to serve is readiness, and behaviour over time is metrics. Do not make one answer another's question.
- **Readiness fails closed and says little.** A 503 with a generic reason; no dependency internals in the body.
- **Counters count, histograms time, and names are stable.** A renamed metric is a broken dashboard; add a new one and retire the old deliberately.
- **Alerts are configuration, not code.** A threshold that lives in a script cannot be reviewed by an operator.
- **Never log what you would not print on a slide.** Tokens, emails, workspace identifiers, SQL, driver messages and provider payloads stay out of logs and out of metric labels.
- **A signal earns its place by the decision it enables.** If nothing changes when it fires, it is not observability, it is noise.

## Implementation guidelines

**Touching a request path.** Record the outcome you already branch on. The existing helpers (`observe`, `increment`) are the way in; a new mechanism is a defect unless the existing one cannot express it. Record a failure once, at the layer that decides, not at every layer it passes through.

**Adding a metric.** Follow the vocabulary: `crm_<area>_<thing>_total` for a counter, `crm_<area>_<thing>_seconds` for a duration. Labels must be bounded - a route pattern, an action name, an outcome - never an id.

**Adding an alert.** Add the rule to `ops/alerts.json` with its threshold, its window and what an operator should do, then evaluate it against real metrics before claiming it works.

The four rules in the file today, with the expression and the window each one uses:

| Rule | Expression | Window | For | Severity | What a person does |
|---|---|---|---|---|---|
| `ApiFailing` | `rate(crm_api_requests_total{status="5xx"}) > 0` | 5m | 1m | page | Check `/api/ready`; if it is ready, read the first 5xx by request and action |
| `DatabaseUnavailable` | `rate(crm_ready_checks_total{outcome="unready"}) > 0` | 5m | 0m | page | Confirm with `/api/ready`, then the Neon project status and the pool's connection limit |
| `ApiSlow` | `histogram_quantile(0.95, rate(crm_api_duration_seconds_bucket[5m])) > 1.5` | 5m | 5m | ticket | Find the action that dominates the histogram, then its dashboard queries |
| `AuthFailureSpike` | `rate(crm_auth_failures_total) > 1` | 5m | 5m | ticket | Which reason dominates, `unauthenticated` against `forbidden`, and whether the traffic comes from one address |

Two things about that table are easy to get wrong. The `rate` rules need two scrapes to have a delta, so the script keeps the previous scrape in `/tmp/alert-state.json` and reports `pending` - with the note "first scrape; a rate needs two" - rather than inventing a rate; `--state <file>` keeps a different one. And a counter only goes up, which is why `DatabaseUnavailable` is a rate over the window rather than `crm_ready_checks_total{outcome="unready"} > 0`: the rate returns to zero on the first clean scrape after recovery, while the raw counter would fire for ever after a single failure.

**Capturing metrics to test a rule against.** Two scrapes a minute apart, so the rate rules have a delta:

```bash
curl -s -H "Authorization: Bearer $METRICS_TOKEN" http://127.0.0.1:3000/api/metrics > /tmp/metrics-1.txt
sleep 60
curl -s -H "Authorization: Bearer $METRICS_TOKEN" http://127.0.0.1:3000/api/metrics > /tmp/metrics-2.txt
node scripts/check-alerts.mjs --metrics-file /tmp/metrics-1.txt --state /tmp/alert-state-1.json; echo "first exit=$?"
node scripts/check-alerts.mjs --metrics-file /tmp/metrics-2.txt --state /tmp/alert-state-1.json; echo "second exit=$?"
```

The first call establishes the baseline and prints `pending` for the rate rules; the second decides. Exit 0 means no rule fired, exit 1 means at least one did and prints its severity, its summary and its runbook step, exit 2 means the script itself failed. An alert nobody has evaluated is not an alert.

The metric names it can be written against are the `crm_` vocabulary in `api/_lib/metrics.ts`: `crm_api_requests_total`, `crm_api_duration_seconds` (histogram, so `_bucket`, `_count`, `_sum`), `crm_auth_failures_total`, `crm_db_errors_total`, `crm_ready_checks_total`, `crm_ready_duration_seconds`, `crm_email_sends_total`, `crm_webhook_events_total` and `crm_rate_limited_total`. A rule that names a metric outside that list evaluates as `unparsed`, which is a rule that can never fire.

**The scheduled job.** Keep `CRON_SECRET` as the only authentication, never in a query string, and make the job idempotent with a durable claim so an overlap does not double-publish. Its failure must be visible as a metric or an alert, not only as a log line.

**Health and readiness.** Extend readiness only with a bounded check that cannot hang. A readiness check that calls a slow dependency turns a partial outage into a full one.

## Anti-patterns

- Making `/api/metrics` public, or dropping the `METRICS_TOKEN`/loopback guard.
- A readiness body that names a host, a driver or a stack.
- A metric label carrying a workspace, a user, an email or a path with an id.
- A second metrics library alongside the existing one.
- A threshold hard-coded in a script instead of `ops/alerts.json`.
- Logging a caught error object whole, including its message from the database driver.
- Adding a dashboard or a vendor SDK as part of a feature change.
- Claiming observability because a `console.log` was added.

## Security considerations

- The metrics endpoint is an information leak by nature: it reveals traffic shape and failure modes. It stays behind `METRICS_TOKEN` or loopback, and a change to that guard is a security change.
- Labels and logs are permanent and searchable. No PII, no secrets, no customer content, no SQL text with bound values.
- A generic error to the client and a specific one to the operator is the correct split; the reverse is how enumeration attacks work.
- `CRON_SECRET` in a query string leaks through proxy logs; use the header, as the existing job does.

## Testing and validation

- `node scripts/check-alerts.mjs --metrics-file <file>` against captured metrics is the only proof a rule works.
- A new metric is proved by a request that produces it, then reading `/api/metrics` output.
- A readiness change is proved by both outcomes: 200 when the dependency answers, 503 when it does not, with a generic body in each.
- The existing unit and integration suites must still pass; a metrics change that breaks a handler test is a behaviour change in disguise.
- Report what ran, on which commit, and what was not exercised.

## Definition of done

- The signal is recorded at the layer that decides, using the existing helpers and the `crm_` vocabulary.
- No PII, secret or unbounded label was added to a metric, a log line or a response body.
- Any new alert is in `ops/alerts.json` and was evaluated against real captured metrics.
- Health, readiness and metrics still answer their own question and nothing else.
- What could not be verified locally - a real scrape, a real page, a real cron run - is stated.

## Related skills

`devops-vercel` for deployment, schedules and recovery, `security-review` for what may be exposed, `database-operations` for database-level signals, `testing-quality` for the commands.
