---
name: performance-and-capacity
description: Set and hold the server-side latency budget and the capacity model for this API and database - the numbers each endpoint class is held to, the exact commands that check them, the Neon pool configuration and the concurrency at which it fails, and a capacity worksheet whose inputs are already named.
---
# Performance and capacity

## Purpose and scope

Owns the server-side number: the latency budget each endpoint class is held to, the commands that check it, the pool and platform configuration that decides when concurrency breaks, the cache register, and the capacity model that turns those into "this holds N concurrent users and one user costs X a month". It does not own the access path itself - the plan, the index, the pagination mechanics and the pool as a budget are `database-performance`; it does not own what ships to the browser, the Core Web Vitals story, the source-level guards or indexability, which are `performance-and-seo`; it does not own the metric, the alert or the dashboard, which are `observability`; and it does not own the run that measures, which is `load-testing`.

The split against `performance-and-seo` is by surface. That skill answers "is this fast enough in the browser and will it be found"; this one answers "is this fast enough on the server and for how many people". A change that adds a client component is theirs; a change that adds a statement per request is this one's. Where the two meet - a server render that blocks first paint - the browser budget wins, because the user is waiting on the screen, and this skill says which statement to move.

The split against `database-performance` is by layer. That skill owns how to make one query fast and how to prove it with a plan. This skill owns which paths owe that discipline, what they must return to, and what the whole system holds once they do. A new index is their change; a budget that requires the index is this one's.

## When to activate

- Adding or changing a read path, an endpoint, an action or a query.
- A screen that feels slow, a p95 that moved, or an `ApiSlow` alert.
- Adding a cache, changing a cache header, or deciding whether a response may be cached.
- Planning a launch, a pilot or a sales demo, and needing to say how many users this holds.
- Being asked what the platform costs to run, or what one workspace costs per month.
- Reading a `load-testing` result against the budget.

Not for: the plan and the index (`database-performance`), the browser budget (`performance-and-seo`), the alert rule (`observability`), the deploy topology (`devops-vercel`).

## Current state

Read the tree; every line is in it, and the numbers are facts about this commit rather than targets.

- **One latency number is enforced, and it is an alert rather than a budget.** `ops/alerts.json` holds `ApiSlow` at p95 over 1.5 s on `crm_api_duration_seconds`. It is one number for 124 actions.
- **The histogram is per action.** `crm_api_duration_seconds{action}` in `api/_lib/metrics.ts`. Its labels are a fixed list of action names, never a workspace or a user, so a budget is set per class of action and not per tenant.
- **No budget per class existed before this skill.** The table below is the commitment; `docs/engineering/performance-budgets.md` holds the measured column and the plan records behind it.
- **The pool is four connections per instance.** `getPool` in `api/_lib/db.ts` sets `max: 4`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 10_000`, and counts a pool error instead of letting it end the process.
- **One request can want the whole pool.** `runDashboard` issues nine measured statements through `Promise.all` on the pool, after the workspace upsert, so a single dashboard read can occupy all four connections at once. The handler logs the count per request as `[dashboard-summary]` with `queryCount`.
- **Nothing sets `statement_timeout`.** A slow statement holds its connection until it finishes or the function is terminated at the platform duration, 300 s by default.
- **There is no HTTP cache, deliberately.** `api/db/[action].ts` and `server.ts` set `Cache-Control: no-store`, and `src/lib/performance.guard.test.ts` asserts the adapter keeps it. The caches that exist are in-process: `tableColumns()` caches `information_schema` per process, and the Firebase token cache is bounded by a 5-minute TTL and the token's own expiry.
- **Instances are shared.** Vercel Functions run with fluid compute, where several invocations run in one instance and therefore share one pool.
- **No load test exists yet.** `load-testing` ships the harness; until it has run against the rig, the measured column below is empty and says so.

## The budget

These are the numbers the code is held to, per class. They are the contract; `docs/engineering/performance-budgets.md` records what was measured against them.

| Class | Actions it covers | p50 | p95 | p99 | Error ceiling |
| --- | --- | --- | --- | --- | --- |
| Session | `dashboard` bootstrap, workspace upsert, token verification on a warm instance | 200 ms | 500 ms | 1000 ms | 0.1% |
| Interactive read | `dashboard`, `board`, `companies-page`, `contacts-page`, `competitor-overview`, `competitor-detail`, `notifications` | 250 ms | 800 ms | 1500 ms | 0.5% |
| Search | `global-search`, `competitors-page` with a term, `market-insights`, `competitor-compare` | 400 ms | 1000 ms | 2000 ms | 1% |
| Write | `write`, `website-pricing-save`, `workflow-transition`, `comms-ingest` | 300 ms | 800 ms | 1500 ms | 0.5% |
| Document | `website-pricing-admin` plus the client render of the quote and the proposal, `assistant-propose` | 500 ms | 1500 ms | 3000 ms | 1% |
| Background | `cron/social`, `channels/feed`, `social-tick`, webhook ingress | 500 ms | 2000 ms | 5000 ms | 2% |

Why these numbers:

- **Every p95 sits below the `ApiSlow` threshold of 1.5 s.** A budget looser than the alert would raise a ticket against traffic that is inside its budget, and an operator who learns to ignore that alert has lost the only latency signal the product has. The Document class is the one exception at 1.5 s exactly, which is why `assistant-propose` carries its own longer allowance in the document and not in the alert.
- **The shape is the community baseline for a REST API, tightened where the work is small and loosened where it is not.** p95 500 ms and p99 1000 ms for a generic REST call, 300/500 for a session, 800/1500 for a search or a write, from the threshold table in the QAInsights `perf` skill opened on 2026-12-22. This repository's interactive reads are held 300 ms looser than that baseline because one read is up to ten statements against a four-connection pool, and a budget the code cannot meet on day one is a budget that gets edited rather than met.
- **The error ceiling is part of the budget.** An endpoint that meets its p95 because it fails fast is not meeting it. `Session` at 0.1% is the strictest because a failed bootstrap is a blank application, not one broken screen.
- **The first `load-testing` run replaces these.** If a class cannot meet its number, the finding is the budget and the run is the evidence; the number moves only in a change that says so, and only once.

## Required investigation

1. Which class does this endpoint belong to, and what does the table above say it may cost? An action with no class is an action nobody is holding to a number.
2. What does the histogram say today? `curl -s localhost:3000/api/metrics | grep crm_api_duration_seconds_bucket | grep action=\"<action>\"` on the rig, or the same from the metrics endpoint in production with `METRICS_TOKEN`.
3. How many statements does the handler issue, and how many at once? Read the handler; where it logs a count (`[dashboard-summary]`), read the log rather than counting by eye.
4. What does the request hold while it waits: a connection, a provider call, a render? A request holding a connection across a slow provider call is a pool problem before it is a latency problem.
5. Is there a cache in this path, who owns it, and what invalidates it? Read the cache register below before adding a fifth.
6. Which capacity input does this change: connections per request, statements per request, request duration, or bytes returned? Update the worksheet in the same change.

## Engineering principles

- **A budget is a number with a class, a surface and an owner.** "Fast" is not a budget; "interactive read, p95 800 ms, checked by a threshold in `loadtest/journeys/dashboard-read.js`" is.
- **The budget is held at the layer that can break it.** The query discipline belongs to `database-performance`; this skill decides which paths are worth it and what they must return to.
- **Latency is a distribution, not an average.** p50 is what the product feels like, p95 is what a busy tenth of requests feel like, p99 is what the retries and the slowest users see. An average hides the tail that gets reported.
- **Concurrency is the unit of capacity, not traffic.** Users think between actions, so the number that matters is how many requests are in flight at once against four connections per instance.
- **A cache without an owner and an invalidation rule is a bug with a delay.**
- **Measure, then state.** Every number carries either a measurement with its date or the word proposed. A capacity claim with no run behind it is a guess in a table.
- **Prefer less work to faster work.** One statement instead of nine, one round trip instead of four, beats tuning what should not run.

## Implementation guidelines

### Checking the budget, by hand

The rig is the only environment these run against. `scripts/rig-up.sh` starts it; `. /tmp/rig.env` exports its database URL.

```bash
scripts/rig-up.sh                 # app on :3000, seeded workspace, auth emulator
. /tmp/rig.env
```

**The p95 of one action, from the running app.** This is the measurement the budget is compared to:

```bash
curl -s localhost:3000/api/metrics \
  | grep 'crm_api_duration_seconds_bucket' \
  | grep 'action="dashboard"'
```

Read `le="0.8"` and `le="1.5"` against `_count`: the fraction under each bound is the p95 and p99 check. A dashboard read that is over 800 ms in 5% of samples is outside its class budget before anyone opens a screen.

**The statements per request, from the handler's own log.** The dashboard logs each statement with its index and duration. The token is the rig's verified user, signed in against the emulator the same way the load harness does it:

```bash
ID_TOKEN=$(curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key" \
  -H 'Content-Type: application/json' \
  -d '{"email":"rig@aqarcode.test","password":"RigPass1234","returnSecureToken":true}' \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).idToken))")

curl -s -X POST localhost:3000/api/db/dashboard \
  -H "Authorization: Bearer $ID_TOKEN" -H 'Content-Type: application/json' -d '{}' >/dev/null
# then read the server's stdout for [dashboard-query] and [dashboard-summary]
```

`queryCount` in `[dashboard-summary]` is the number that goes into the capacity worksheet. Do not count statements by eye: a helper that fans out is invisible in the source and obvious in the log.

**The plan for the two hot statements.** `database-performance` owns how to read a plan; these are the exact statements and what this schema should show.

```bash
# 1. The companies page count, default filters, first page.
psql "$DATABASE_URL" -c "explain (analyze, buffers)
select count(*)::text as count from crm.companies c
  left join crm.sectors sector on sector.id = c.sector_id and sector.workspace_id = c.workspace_id
  left join crm.countries country on country.id = c.country_id and country.workspace_id = c.workspace_id
  left join crm.regions governorate on governorate.id = c.governorate_id and governorate.workspace_id = c.workspace_id
  left join crm.regions city on city.id = c.city_id and city.workspace_id = c.workspace_id
  left join crm.regions area on area.id = c.area_id and area.workspace_id = c.workspace_id
  left join lateral (select min(ps.position) as position from crm.pipeline_stages ps
    where ps.workspace_id = c.workspace_id and ps.sector_id = c.sector_id
      and ps.code = coalesce(c.current_stage_code, 'new')) stage_position on true
where c.workspace_id = 'SEEDED_WORKSPACE_ID' and c.is_deleted = false;"
```

Expect: an index-only or index scan on a `workspace_id`-prefixed index, with the five reference joins as small hash or nested-loop joins. `Index Only Scan using companies_ws_updated_idx` or a bitmap scan over it is the shape. A `Seq Scan on companies` here means one of two things and both are findings: the predicate is not reaching the index, or the planner has decided the tenant is most of the table, which at this schema's size means the table is being read for every tenant to answer one tenant's count.

```bash
# 2. The companies page itself, default sort, first page of 25.
#    Reuse the six join lines from statement 1 verbatim; the statement comes from the handler, never
#    from a retyping of it.
psql "$DATABASE_URL" -c "explain (analyze, buffers)
select c.id, to_jsonb(c) as doc, c.updated_at as cursor_sort_value
from crm.companies c
  <the same six joins as statement 1>
where c.workspace_id = 'SEEDED_WORKSPACE_ID' and c.is_deleted = false
order by c.updated_at desc nulls last, c.id desc
limit 26;"
```

Expect: `Limit` at the top, an `Index Scan using companies_ws_updated_idx` beneath it, and no `Sort` node above the scan. A `Sort` node means the index does not serve the sort column: check `companySortColumn` in `api/_lib/db.ts` against the index list, because every sort option in that switch needs a `(workspace_id, <column>)` index or it sorts the whole tenant per request. A `Filter:` line removing most rows means the predicate is applied after the scan, which is the same cost as a seq scan for that predicate.

```bash
# 3. One dashboard statement, the company totals.
psql "$DATABASE_URL" -c "explain (analyze, buffers)
select count(*) filter (where is_deleted = false)::text as total_companies,
       count(*) filter (where is_deleted = false and created_at >= now() - interval '7 days')::text as added_this_week
from crm.companies where workspace_id = 'SEEDED_WORKSPACE_ID';"
```

Expect an index-only scan. `Filter:` rows removed in the thousands against `Rows Removed by Filter` means the count is walking the tenant's whole row set, which is the first dashboard statement to notice a large workspace.

**What a sequential scan means here.** The tables are not partitioned, so a sequential scan reads every tenant's rows to answer one tenant's question. On the seeded rig that is a few dozen rows and looks harmless; the cost is proportional to the whole table, so the same plan is the wall at a hundred thousand rows. On a hot path a seq scan is therefore a capacity finding, not a style finding: it converts table size into request latency for every workspace at once, and it holds a connection for the whole scan.

### The pool, and the number that makes it fail

This is the configuration in the tree, and it is not a default to be tuned later:

| Setting | Value | Where | What it decides |
| --- | --- | --- | --- |
| `max` | 4 | `getPool`, `api/_lib/db.ts` | concurrent statements per instance |
| `idleTimeoutMillis` | 30 000 | same | how long an idle connection is kept before the pool closes it |
| `connectionTimeoutMillis` | 10 000 | same | how long a statement waits for a connection before it fails |
| `statement_timeout` | not set | nowhere | nothing bounds how long a statement holds its connection |
| Pool `error` listener | counts `crm_db_errors_total{action="pool"}` | same | a failover degrades instead of ending the process |

**The failure number is 2.** One dashboard read issues ten statements and runs nine of them through `Promise.all` on the pool, so a single dashboard read can hold all four connections. The second dashboard read arriving in the same instance waits for a connection. At `D` seconds per read, a second read is refused with a 5xx after 10 s if no connection frees up in that window, and the client sees a failure rather than a slow screen.

**The platform's contribution to that number.** Fluid compute runs several invocations in one instance, so concurrent requests inside one instance share those four connections; it does not give each request its own. Vercel scales instances out automatically, so the fix at the instance level is a smaller connection footprint per request, not a larger pool.

**The database's ceiling, and why the pooler is not the first wall.** Neon's pooler accepts up to 10,000 client connections (`max_client_conn`) and runs PgBouncer in transaction mode; the limit that binds a pool of four per instance is `default_pool_size`, 90% of the compute's `max_connections`:

| Compute | `max_connections` | `default_pool_size` (90%) | Instances at 4 connections each before the pool fills |
| --- | --- | --- | --- |
| 0.25 CU | 112 | ~100 | ~25 |
| 0.5 CU | 225 | ~202 | ~50 |
| 1 CU | 450 | ~405 | ~101 |

Four connections are reserved for the Neon superuser and monitoring uses a few more, so the usable figure at 0.25 CU is about 105, and the row above rounds down to 100 deliberately. These are Neon's published figures read on 2026-12-22 from the connection-pooling page cited below; re-read them before quoting a ceiling, because the compute size is a setting and the table is a function of it.

**Transaction mode has one consequence for this schema.** PgBouncer returns the server connection to the pool after each transaction, so a `SET` does not survive to the next statement and can leak to another client. This repository qualifies every table (`crm.companies`, `crm.workspaces`, `crm.api_rate_limits`) rather than setting `search_path`, which is the right side of that line: keep it that way, and use `set_config(..., true)` inside a transaction if a per-request value is ever needed.

**The fixes, in order of preference.** Fewer statements per request, then fewer connections per request, then a bigger compute, and only then a bigger `max`. Raising `max` moves the wall to `default_pool_size` and leaves the handler shape that caused it.

### Caching, with an owner each

| Cache | Where | Owner | Invalidation | State |
| --- | --- | --- | --- | --- |
| API responses | `api/db/[action].ts`, `server.ts` | `backend-api` | none: `no-store`, asserted by `src/lib/performance.guard.test.ts` | in place |
| `tableColumns()` | `api/_lib/db.ts` | `database-performance` | per process; a schema change needs a new process | in place |
| Firebase token verification | `api/_lib/firebaseTokenCache.ts` | `security-review` | 5-minute TTL, and the token's own `exp` less a 30 s skew | in place |
| Hashed build assets | `vercel.json` `headers` | `devops-vercel` | content hash in the filename, `immutable` for a year | in place |
| Next route cache (target) | `apps/<app>` | the app that owns the route | an explicit revalidate tag per route, named in the app | not built |

A new cache is not merged until it has a row: what is cached, where, who owns it, what invalidates it, and how a stale read would be noticed. A private response is never cached in a shared layer - `no-store` is a correctness rule before it is a performance rule. An in-process cache is per instance and therefore approximate: `tableColumns()` is right to cache `information_schema` and wrong to be trusted after a schema change in the same process.

### The capacity worksheet

The full method, the arithmetic and the filled sheet are in `docs/engineering/capacity-model.md`. The inputs are fixed; only their values are blank until a run fills them:

| Input | Symbol | Source | Current value |
| --- | --- | --- | --- |
| Pool connections per instance | `P` | `getPool` in `api/_lib/db.ts` | 4 |
| Peak concurrent statements per request | `c` | the handler; `[dashboard-summary] queryCount` for the dashboard | 4 for the dashboard, 1 for a serial read |
| Request duration | `D` | `crm_api_duration_seconds{action}` p95 | to measure |
| Requests per user per session | `r` | the journey in `loadtest/journeys/` | 1 for a dashboard refresh, 2 for a search |
| Think time between actions | `t` | an assumption, stated | 20 s for a read-heavy CRM session |
| Database connection ceiling | `C` | Neon `default_pool_size` for the compute | ~100 at 0.25 CU |
| Instances | `I` | Vercel, measured in the run | 1 for the floor |

The arithmetic, in the order that finds the wall first:

1. **Requests per second per instance**: `rate = P / (c × D)`. With `P = 4`, `c = 4` and `D = 0.8 s`, that is 1.25 requests per second for the dashboard.
2. **Concurrent users per instance**: `users = rate × (t + D)`. With `t = 20 s` that is 26 users.
3. **The instance wall**: `2` concurrent dashboard reads on one instance, because the first can hold all four connections.
4. **The database wall**: `I = C / P`, so ~25 instances at 0.25 CU, which is ~650 concurrent users at the figures above.
5. **Cost per user per month**: `R × (A × 0.128 / 3 600 000 + 2 × D / 3600 × 0.0106 + 0.60 / 1 000 000) + Neon share`, where `R` is requests per user per month and `A` is active CPU milliseconds per request, both measured. The three prices are Vercel's, read on 2026-12-22 from the pricing page cited below, for active CPU per hour, provisioned memory per GB-hour and invocations per million.

**What breaks first, in order, for the current shape:**

1. **The instance's own pool, at the second concurrent dashboard read.** A read wants four connections; a second read queues and can fail after 10 s.
2. **The connection with no `statement_timeout`.** A slow statement holds one of four connections for up to the function's 300 s duration; three such statements stop the instance serving anything.
3. **Deep OFFSET paging** on `companies-page` and `contacts-page`, which is a cost that grows with the page number by construction.
4. **The non-sargable region and property-type filters**, which walk the tenant's rows on every filtered request.
5. **The database's `default_pool_size`**, last, and only once the instance count is large.

Nothing in that list is a database that is too small. Every item is a handler shape.

## Anti-patterns

- A latency budget with no class, no surface and no owner.
- Raising a budget, or the `ApiSlow` threshold, so a regression stops being red.
- Averaging a cold run and a warm run into one number.
- Treating the four-connection pool as a tuning knob instead of a ceiling.
- Fixing pool exhaustion by raising `max` while a handler still holds a connection across a slow call.
- Setting `search_path` on a pooled connection and expecting it to survive.
- Adding a cache with no invalidation rule, or caching a private response in a shared layer.
- Quoting a capacity number that no run produced.
- Quoting a monthly cost from a price you did not read on the day you quoted it.
- Optimising a statement that should not be issued.

## Security considerations

- **An unbounded query is an availability risk and therefore a security control.** One caller asking for a large page can hold the pool for every workspace on the instance.
- **A plan, a metrics sample and a log line are all customer data at the edges.** A plan carries literal values; share the shape, not the rows.
- **Capacity numbers are not a published promise.** They are a model over one environment's measurements. A contract, a status page or a public claim that quotes one needs the user's decision.
- **A cost figure is commercially sensitive.** What the platform costs to run per workspace does not go into a public document, a PR body or a skill.
- **A load test is traffic against a real environment.** That rule lives in `load-testing`, and it is why this skill never measures against production to fill its table.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| An endpoint meets its budget | `crm_api_duration_seconds{action}` for that action over a stated window, or a `load-testing` threshold that passed |
| A change did not move the tail | The same histogram before and after, p95 and p99, same action, same seed |
| The pool is not the limit | The run's error rate and `crm_db_errors_total{action}` stayed flat as concurrency rose |
| A cache is safe | Its register row: owner, invalidation, and the read that would show it stale |
| The capacity number is real | A run that reached it, or a model whose every input is a measurement |

- `pnpm run test` keeps the structural guards honest: `src/lib/performance.guard.test.ts` holds ten assertions about the read path, and a budget claim that contradicts one is a claim about a path that changed.
- `node scripts/check-alerts.mjs` proves the alert a budget sits under still evaluates, against captured metrics.
- Say which of these ran, on which commit, and which are still assumptions.

## Definition of done

- [ ] The endpoint has a class, and the class has p50, p95, p99 and an error ceiling in the table above.
- [ ] Its p95 is inside the `ApiSlow` threshold, or the document says why it is not.
- [ ] The plan for a hot statement was read on a database with rows, and the plan is recorded.
- [ ] Any new statement, connection or cache on a hot path is reflected in the worksheet and the cache register.
- [ ] The measured column holds a measurement with its date, or the word proposed.
- [ ] Nothing was raised to make a result pass, and any budget change says what changed and why.
- [ ] The capacity claim names the resource that breaks first, in order.
- [ ] Every number quoted came from the tree, the histogram or a run, and the rest is labelled unmeasured.

## External references

Opened on 2026-12-22. Where a number in this skill came from one of these, it says so above.

- Pool limits, transaction mode, `default_pool_size`, `max_client_conn` and what happens when a pool fills: [Neon, connection pooling](https://neon.com/docs/connect/connection-pooling). The `max_connections` per compute size and the 90% pool figure are adopted from its tables.
- Function duration, the 4.5 MB response cap, the 1,024 file descriptors and the 504 on timeout: [Vercel Functions limits](https://vercel.com/docs/functions/limits).
- Several invocations sharing one instance, and therefore one pool: [Vercel, fluid compute](https://vercel.com/docs/functions/fluid-compute).
- Active CPU, provisioned memory and invocation prices used in the cost formula: [Vercel pricing](https://vercel.com/pricing).
- Why the estimated `rows` is not the rows read, which is the first thing a budget argument gets wrong: [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html).
- The shape of the per-class thresholds, which this table adapts rather than copies: [QAInsights perf skill](https://github.com/qainsights/perf-skills/blob/main/skills/perf/SKILL.md).

## Related skills

`database-performance` for the access path, `performance-and-seo` for the browser budget, `observability` for the metric and the alert, `load-testing` for the harness and the run, `backend-api` for where the statement lives, `devops-vercel` for the platform limits, `decision-records` when a budget or a cache policy becomes a decision.
