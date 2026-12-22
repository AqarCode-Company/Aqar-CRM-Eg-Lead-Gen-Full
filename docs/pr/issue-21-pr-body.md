# #21 — Metrics and alerting beyond logs

Closes #21.

## What answers "is it healthy right now"

`api/_lib/metrics.ts`, a small counter and histogram registry that renders the Prometheus text
format. Labels are bounded on purpose: the action name (a fixed list) and a status class, never a
user, a workspace or a path parameter.

| Metric | Type |
| --- | --- |
| `crm_api_requests_total{action,status}` | counter |
| `crm_api_duration_seconds{action}` | histogram |
| `crm_auth_failures_total{reason}` | counter |
| `crm_db_errors_total{action}` | counter |
| `crm_ready_checks_total{outcome}` | counter |
| `crm_ready_duration_seconds` | histogram |

Three endpoints, with the split the issue asks for:

- `GET /api/health` — liveness only. It says nothing about dependencies, so a load balancer does not
  restart a healthy process because the database blinked.
- `GET /api/ready` — readiness, bounded to 1.5 s: `{"ready":true,"checks":{"database":"ok"}}`, or 503
  with `{"ready":false,"checks":{"database":"unavailable"}}`. It names the dependency and nothing
  else: no host, no driver message, no stack.
- `GET /api/metrics` — the Prometheus text. Bearer `$METRICS_TOKEN` when that is set, otherwise
  loopback only. Never public.

## The alert, proven by triggering it

The rules are data (`ops/alerts.json`: name, expression, window, severity, a summary in plain words,
and the runbook step), evaluated by `scripts/check-alerts.mjs`, which exits non-zero when one fires —
so cron, a GitHub Actions schedule or any monitoring agent can page on it.

Four rules: `ApiFailing` (5xx rate), `DatabaseUnavailable` (readiness saying no), `ApiSlow` (p95 over
1.5 s), `AuthFailureSpike` (auth failures per second).

The proof, in the local rig, with the database deliberately stopped:

```
before:  ok ApiSlow = 0, ok AuthFailureSpike = 0          { "firing": 0 }

pg_ctl stop
  GET  /api/ready        -> 503 {"ready":false,"checks":{"database":"unavailable"}}
  POST /api/db/board     -> 500
  GET  /api/health       -> 200        the process is still alive

after:   FIRING ApiFailing = 0.1523 (threshold 0)
                page: The CRM API is returning 5xx responses.
                runbook: Check /api/ready. If the database is unavailable, the database is the incident...
         FIRING DatabaseUnavailable = 1 (threshold 0)
                page: Readiness is failing: the API cannot reach PostgreSQL.
                runbook: Confirm with /api/ready. Check the Neon project status and the pool's connection limit...
         { "rules": 4, "firing": 2 }        exit code 1

pg_ctl start
  GET /api/ready         -> 200 {"ready":true,...}
after:   ok ApiFailing = 0, ok DatabaseUnavailable = 0    { "firing": 0 }
```

## The defect the drill found

**Stopping the database killed the API process.** `pg`'s pool had no `error` listener, so an idle
client whose connection was terminated raised an unhandled `error` event, and an unhandled event ends
the process. The caller got a dead socket instead of a 503 it could retry, and a Neon failover would
have taken the whole service down. `getPool()` now counts the failure, logs it once, and lets the
pool replace the client. The `GET /api/health -> 200` line in the transcript above is the fix.

## The rule that would have made alerting useless

`DatabaseUnavailable` started as `crm_ready_checks_total{outcome="unready"} > 0`. A counter only goes
up, so it fired for ever after one failure — the classic way an alert channel becomes noise. It is a
rate over the window now, and `tests/alerts.test.ts` refuses any rule that is not a rate or a
quantile, so the next one cannot be written that way.

## What this does not include

Error tracking with source maps, and dashboards in a hosted tool. The metrics endpoint is the
substrate a scraper needs; which scraper and which dashboard is an account decision, and inventing
one here would be a promise the repository cannot keep. Retention, redaction and access are covered
where they are decided: the endpoint's token, the bounded label set, and the fact that no request
body, token or user identifier is ever recorded.

`docs/engineering/observability.md` carries the procedure, the transcript and the runbooks.
