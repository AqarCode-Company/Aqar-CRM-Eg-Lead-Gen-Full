# Performance budgets: the record

The budget itself - the classes, the numbers and the rules - is in
[`.agents/skills/performance-and-capacity/SKILL.md`](../../.agents/skills/performance-and-capacity/SKILL.md).
This page is the record behind it: what was measured, when, on which commit, and which plan a hot
statement produced. A number in the skill without a row here is a proposal.

## The measured column

One row per action, filled from `crm_api_duration_seconds{action}` on the rig or from a
`load-testing` run. An action with no row is being held to a proposed number, and the row says so.

| Action | Class | Measured p50 | Measured p95 | Measured p99 | Error rate | Source | Date |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dashboard` | interactive read | - | - | - | - | not measured | - |
| `board` | interactive read | - | - | - | - | not measured | - |
| `companies-page` | interactive read | - | - | - | - | not measured | - |
| `contacts-page` | interactive read | - | - | - | - | not measured | - |
| `competitor-overview` | interactive read | - | - | - | - | not measured | - |
| `competitor-detail` | interactive read | - | - | - | - | not measured | - |
| `competitors-page` | search | - | - | - | - | not measured | - |
| `global-search` | search | - | - | - | - | not measured | - |
| `market-insights` | search | - | - | - | - | not measured | - |
| `write` | write | - | - | - | - | not measured | - |
| `website-pricing-admin` | document | - | - | - | - | not measured | - |
| `website-pricing-public` | document | - | - | - | - | not measured | - |

Every row says "not measured" on purpose. The repository has no baseline yet: the harness in
`tests/load/` is new and its first `load` run of each journey fills these rows. Writing a number here
that no run produced is the one thing this page exists to prevent.

## How a row is filled

1. `scripts/rig-up.sh` and `. /tmp/rig.env`, so the app and a seeded database are running.
2. `tests/load/run.sh <journey> load` for the journey that exercises the action. The run record is
   `tests/load/results/load-<journey>.json` and carries the percentiles for the journey.
3. For an action inside a journey that carries several (the proposal journey calls three), read the
   action's own line from the run: the harness tags every request with its action, so
   `http_req_duration{action:website-pricing-admin}` is in the same record.
4. Copy the percentiles here with the record path and the date, then adopt the run as the baseline:
   `node tests/load/report.mjs --journey <journey> --write`.

The rig is not production. Its token check is the Auth emulator and it pays no cold start, so an
absolute number here is optimistic; it is the *comparison* between two runs on the same rig that
transfers.

## The plan record

A hot statement gets a plan on record before it gets a budget, and the plan is re-read when the
statement's shape changes. `database-performance` owns how to read a plan; this table is where the
result is kept so the next reader does not have to re-derive it.

| Statement | Where it lives | Expected plan | What would make it wrong | Date | Commit |
| --- | --- | --- | --- | --- | --- |
| Companies page count, default filters | `runCompaniesPage` in `api/_lib/db.ts` | Index-only or bitmap scan on a `workspace_id`-prefixed index, small hash joins to the reference tables | `Seq Scan on companies`: the predicate is not reaching the index, or the tenant is most of the table | - | - |
| Companies page, first page of 25, default sort | `runCompaniesPage` in `api/_lib/db.ts` | `Limit` over `Index Scan using companies_ws_updated_idx`, no `Sort` node | A `Sort` above the scan means the sort column has no `(workspace_id, <column>)` index; check `companySortColumn` against the index list | - | - |
| Dashboard company totals | `runDashboard` in `api/_lib/db.ts` | Index-only scan, few rows removed by filter | Large `Rows Removed by Filter`: the count walks the tenant's whole row set | - | - |
| Competitor page count and page | `runCompetitorsPage` in `api/_lib/db.ts` | Scan with a `Filter` on the normalised expression, cost growing with the tenant's competitor count | Anything that suggests the predicate can use an index: it cannot, the wildcard leads | - | - |

The competitor search is recorded as a known non-sargable path rather than a defect: five columns are
normalised and matched with a leading wildcard, so no btree index can serve it. If that path becomes
the ceiling, the fix is a stored normalised column with its own index through
`database-schema-design`, not another expression index guessed at.

## What a sequential scan means on a hot path here

The tables are not partitioned, so a sequential scan reads every tenant's rows to answer one
tenant's question. On the seeded rig that is a few dozen rows and looks harmless. The cost is
proportional to the whole table, which makes it a capacity finding rather than a style finding: it
converts table size into request latency for every workspace at once, and it holds one of four
connections for the whole scan.

## The cache register

| Cache | Where | Owner | Invalidation | State |
| --- | --- | --- | --- | --- |
| API responses | `api/db/[action].ts`, `server.ts` | `backend-api` | none: `no-store`, asserted by `tests/performance-guard.test.ts` | in place |
| `tableColumns()` | `api/_lib/db.ts` | `database-performance` | per process; a schema change needs a new process | in place |
| Firebase token verification | `api/_lib/firebaseTokenCache.ts` | `security-review` | 5-minute TTL, and the token's own `exp` less a 30 s skew | in place |
| Hashed build assets | `vercel.json` `headers` | `devops-vercel` | content hash in the filename, `immutable` for a year | in place |
| Next route cache (target) | `apps/<app>` | the app that owns the route | an explicit revalidate tag per route, named in the app | not built |

A new cache adds a row before it adds code. The row answers four questions: what is cached, who owns
it, what invalidates it, and how a stale read would be noticed. A row that cannot answer the last
two is a cache that will be removed later, or worse, trusted.

## Related documents

- [Capacity model](capacity-model.md): the sheet that turns these numbers into concurrent users and a cost per user.
- [Load testing](load-testing.md): the runs that fill the measured column.
- [`observability`](../../.agents/skills/observability/SKILL.md): the histogram these numbers come from, and the `ApiSlow` alert every budget sits under.
