# The capacity model

How many concurrent users this shape holds, what breaks first, and roughly what one user costs a
month. The method and the formulas are in
[`.agents/skills/performance-and-capacity/SKILL.md`](../../.agents/skills/performance-and-capacity/SKILL.md);
this page is the sheet, and it is arithmetic over measured inputs rather than an estimate.

Nothing below is filled from a run yet. The rows that say `to measure` are the reason the answer is
currently "the model exists and its inputs are named", not "the product holds N users".

## The sheet

| Input | Symbol | Value | Where it comes from | Last read |
| --- | --- | --- | --- | --- |
| Pool connections per instance | `P` | 4 | `getPool` in `api/_lib/db.ts`: `max: 4` | 2026-12-22 |
| Connection wait before failure | - | 10 s | same: `connectionTimeoutMillis` | 2026-12-22 |
| Peak concurrent statements per request | `c` | 4 for the dashboard, 1 for a serial read | `runDashboard` fans out through `Promise.all` on the pool; the handler logs `queryCount` per request | 2026-12-22 |
| Statements per dashboard read | - | 10 | nine measured statements plus the workspace upsert; read `[dashboard-summary]` rather than counting by eye | 2026-12-22 |
| Statements per competitor page | - | 3 | `runCompetitorsPage`: a count, a page, and the workspace upsert | 2026-12-22 |
| Statements per companies page | - | 3 | `runCompaniesPage`: a count, a page, and the workspace upsert | 2026-12-22 |
| Request duration, dashboard | `D` | to measure | `crm_api_duration_seconds{action="dashboard"}` after a load run | - |
| Request duration, competitor search | `D` | to measure | same, `action="competitors-page"` | - |
| Request duration, quote reads | `D` | to measure | same, `action="website-pricing-admin"` | - |
| Requests per user per session | `r` | 1 dashboard, 2 searches | the journeys in `tests/load/journeys/` | 2026-12-22 |
| Think time between actions | `t` | 20 s | an assumption about how a person uses a CRM, stated so it can be argued with | 2026-12-22 |
| Database connections available | `C` | ~100 at 0.25 CU | Neon `default_pool_size`, 90% of `max_connections` (112), less the superuser reserve | 2026-12-22 |
| Instances | `I` | to measure | the platform's own scaling; 1 is the floor for the arithmetic | - |

`c` is the number that matters most and the one most likely to be wrong: it is how many connections
one request can hold at once, not how many statements it issues. A handler that issues ten
statements one after another holds one connection; the dashboard holds up to four because it issues
nine through `Promise.all` on the pool.

## The arithmetic

1. **Requests per second per instance** = `P / (c × D)`. With `P = 4`, `c = 4` and a measured
   `D = 0.8 s`, that is 1.25 dashboard reads per second per instance.
2. **Concurrent users per instance** = `rate × (t + D)`. With `t = 20 s` that is 26 users.
3. **The instance wall** = `P / c` concurrent requests of that journey, so 1 dashboard read at a
   time and a second one queued.
4. **The database wall** = `C / P` instances, so about 25 instances at 0.25 CU, which is about 650
   concurrent users at the figures above.
5. **Cost per user per month** = `R × (A × 0.128 / 3 600 000 + 2 × D / 3600 × 0.0106 + 0.60 / 1 000 000) + Neon share`,
   where `R` is requests per user per month and `A` is active CPU milliseconds per request.

The worked numbers above use a placeholder `D` of 0.8 s so the shape of the answer is visible. They
are arithmetic, not a measurement: replace `D` with the run's p95 and the same five steps give the
real answer.

## The prices in step 5

Read on 2026-12-22 from [Vercel pricing](https://vercel.com/pricing). They are inputs, not facts
about this repository, and they change: re-read them on the day a cost is quoted.

| Unit | Price as listed | Used for |
| --- | --- | --- |
| Fluid active CPU | $0.128 per hour | the CPU part of one request |
| Fluid provisioned memory | $0.0106 per GB-hour | 2 GB held for the request's duration |
| Function invocations | $0.60 per 1M | one per request |

Neon bills compute hours and storage; its
[pricing page](https://neon.com/pricing) carries the CU-hour rate and worked monthly examples,
including an always-on 0.25 CU database at about 190 CU-hours a month. Divide that share by the
workspace count to get the database part of one user's cost.

What this deliberately does not produce: a price to quote a customer. A cost per user is
commercially sensitive and belongs in the user's decision, not in a public document.

## What breaks first, in order

1. **The instance's own pool, at the second concurrent dashboard read.** One read wants four
   connections; a second queues and can fail after 10 s.
2. **The connection with no `statement_timeout`.** A slow statement holds one of four connections for
   up to the function's 300 s duration; three of them stop the instance serving anything.
3. **Deep OFFSET paging** on `companies-page` and `contacts-page`, whose cost grows with the page
   number by construction.
4. **The non-sargable region and property-type filters**, which walk the tenant's rows on every
   filtered request.
5. **Neon's `default_pool_size`**, last, and only once the instance count is large.

Every item is a handler shape, not a database that is too small. That is the finding this model
exists to produce.

## Filling the sheet

A run fills it, not an argument:

```bash
scripts/rig-up.sh
. /tmp/rig.env
tests/load/run.sh dashboard-read load
```

Then copy the run's p95 into `D`, record the run's path next to the row, and redo the five steps.
When a number changes, the change that changed it says so here.

## Related documents

- [Performance budgets](performance-budgets.md): the budget the runs are measured against, and the plan record.
- [Load testing](load-testing.md): how a run is executed and compared.
- [Neon connection pooling](https://neon.com/docs/connect/connection-pooling): the pool limits the `C` input comes from.
- [Vercel Functions limits](https://vercel.com/docs/functions/limits): the duration, response size and file-descriptor ceilings.
