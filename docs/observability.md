# Metrics, readiness and alerting

The log answers "what happened". This answers "is it healthy right now", without reading one.

## What is counted

`api/_lib/metrics.ts` is a small counter and histogram registry that renders the Prometheus text
format. Cardinality is bounded on purpose: labels are the action name (a fixed list of 124) and a
status class, never a user, a workspace or a path parameter.

| Metric | Type | Why it exists |
| --- | --- | --- |
| `crm_api_requests_total{action,status}` | counter | how much the API is doing, and how much of it is failing |
| `crm_api_duration_seconds{action}` | histogram | which action is slow, not just that something is |
| `crm_auth_failures_total{reason}` | counter | a broken client deploy or credential stuffing, separated by reason |
| `crm_db_errors_total{action}` | counter | database failures, including pool-level ones (`action="pool"`) |
| `crm_ready_checks_total{outcome}` | counter | readiness answered, and how often it said no |
| `crm_ready_duration_seconds` | histogram | whether the dependency check itself is slow |
| `crm_rate_limited_total{route}` | counter | requests refused by the Node adapter's fixed-window limiter, by route |

## Where a person can see it

| Endpoint | What it says | Who can read it |
| --- | --- | --- |
| `GET /api/health` | liveness only: the process is serving. Deliberately says nothing about dependencies, so a load balancer does not restart a healthy process because the database blinked | anyone |
| `GET /api/ready` | readiness: `{"ready":true,"checks":{"database":"ok"}}`, or 503 with `{"ready":false,"checks":{"database":"unavailable"}}`. Bounded to 1.5 s, and it never names a host, a driver message or a stack | anyone |
| `GET /api/metrics` | the Prometheus text above | `Authorization: Bearer $METRICS_TOKEN` when that variable is set; otherwise loopback only |

## The alert that fires, and the proof it fires

`ops/alerts.json` holds the rules as data: name, expression, window, severity, a summary in plain
words, and the runbook step. `scripts/check-alerts.mjs` evaluates them against the metrics endpoint
and exits non-zero when one fires, so anything that can run a command on a timer can page on it.

Four rules: `ApiFailing` (5xx rate), `DatabaseUnavailable` (readiness saying no), `ApiSlow` (p95 over
1.5 s), `AuthFailureSpike` (authentication failures per second).

It was proven by breaking it on purpose, in the local rig, with the database stopped:

```
$ node scripts/check-alerts.mjs          # before
ok     ApiSlow = 0 (threshold 1.5)
ok     AuthFailureSpike = 0 (threshold 1)
{ "rules": 4, "firing": 0 }

$ pg_ctl stop                            # the failure
$ curl /api/ready        -> 503 {"ready":false,"checks":{"database":"unavailable"}}
$ curl POST /api/db/board -> 500
$ curl /api/health        -> 200         # the process is still alive, which it was not before

$ node scripts/check-alerts.mjs          # after
FIRING ApiFailing = 0.1523 (threshold 0)
       page: The CRM API is returning 5xx responses.
       runbook: Check /api/ready. If the database is unavailable, the database is the incident...
FIRING DatabaseUnavailable = 1 (threshold 0)
       page: Readiness is failing: the API cannot reach PostgreSQL.
       runbook: Confirm with /api/ready. Check the Neon project status and the pool's connection limit...
{ "rules": 4, "firing": 2 }              # exit code 1

$ pg_ctl start                           # recovery
$ curl /api/ready        -> 200 {"ready":true,...}
$ node scripts/check-alerts.mjs          # back to
ok     ApiFailing = 0 (threshold 0)
ok     DatabaseUnavailable = 0 (threshold 0)
{ "rules": 4, "firing": 0 }
```

The rule for readiness started as `crm_ready_checks_total{outcome="unready"} > 0`, which fired for
ever after a single failure because a counter only goes up. It is a rate over the window now, and
`tests/alerts.test.ts` refuses any rule that is a bare counter comparison, so the next one cannot be
written that way.

## The defect this found

Stopping the database killed the API process. `pg`'s pool had no `error` listener, so an idle client
whose connection was terminated raised an unhandled `error` event, and an unhandled event ends the
process: the caller got a dead socket instead of a 503 it could retry, and a Neon failover would have
taken the whole service down. `getPool()` now attaches a listener that counts the failure, logs it
once and lets the pool replace the client.

## Running it

```bash
scripts/rig-up.sh
. /tmp/rig.env
curl -s localhost:3000/api/metrics | head
node scripts/check-alerts.mjs                       # exit 0 when nothing fires
METRICS_URL=https://... METRICS_TOKEN=... node scripts/check-alerts.mjs
```

The alert state file (default `/tmp/alert-state.json`) keeps the previous scrape so a rate has a
delta; the first run reports `pending` for rate rules rather than inventing a rate.
