---
name: database-performance
description: Diagnose or prevent slow Aqar CRM database work - query plans, indexes, pagination, pool limits and the known hot paths - and prove the result with a plan rather than an opinion.
---

# Database performance

## Purpose and scope

How to make a query fast here, and how to prove it. Measure first; the repository has real evidence tools and a small pool, so guesses cost more than they usually do. This skill owns the access path: the plan, the index, the page boundary and the connection budget. It does not own the table shape (`database-schema-design`), a schema change that is not about access paths (`database-migrations`), or the metric that would show the regression (`observability`).

## When to activate

A slow screen or action, a new read path, a new filter or sort, a large table, pagination, a missing or unjustified index, or a query you cannot explain the plan of.

Not for: choosing a table shape (`database-schema-design`), or a schema change that is not about access paths (`database-migrations`).

## Required investigation

1. Read the query as written, not as described. A filter applied in TypeScript after the fetch is a full scan the plan will not show.
2. Run `explain (analyze, buffers)` on a disposable database with realistic row counts. A plan on an empty table proves nothing.
3. Read the pool: `max: 4` per process. A query that holds a connection while it waits on something else is a system-wide risk, not a local slow spot.
4. Read the current index list for the table from the catalog, and check whether an existing index already begins with the columns you are about to add.
5. Check the known hot paths below before inventing a new one, and check the region filters that are known to be non-sargable.
6. Measure the end-to-end path: `src/lib/performance.guard.test.ts` holds ten structural assertions, and a query change that breaks one of them fails the unit suite.

## Engineering principles

- **Measure before you change.** A plan, a row count and a duration, or the change is a guess.
- **An index serves a named query.** If you cannot name the query, you are adding write cost to every insert.
- **Predicates must be sargable.** A function or a cast on the column side of a comparison cannot use the index; the rewrite moves the function to the value side.
- **The pool is the budget.** Four connections per process means concurrency is a correctness concern, not a tuning knob.
- **Paginate at the boundary.** Every list endpoint has a bound; an unbounded list is a scan waiting for its first large workspace.
- **A hot path is a contract.** The paths listed below are the ones the product depends on; a change to their shape is a change to the product's latency budget.

## What constrains performance here

| Fact | Value | Consequence |
| --- | --- | --- |
| Pool | `max: 4` per server instance, idle 30s, connect timeout 10s (`api/_lib/db.ts` `getPool`) | Four concurrent statements per instance. A handler that fans out subqueries over a page multiplies that. Parallel serverless instances do not share the pool |
| Generic read cap | `MAX_LIMIT = 5000` (`db.ts`) | A single request can ask for a lot; the page handlers cap lower |
| Indexes | 213 at `0030`; 11 on `companies`; 10 partial indexes; **no GIN, no BRIN** | JSONB and array filters have no index that can serve them today |
| Partitioning | None | Table size grows with tenant count, not per tenant |
| Triggers / functions | None (`0036` adds no triggers or stored functions) | All application behaviour runs through explicit TypeScript handlers |
| Column cache | `tableColumns()` caches `information_schema` per process | A schema change needs a new process to be seen by a warm instance |

## The known hot paths

| Path | Shape | What to watch |
| --- | --- | --- |
| `companies-page` | Filtered list, OFFSET paging (`pageSize` ≤ 100, `page` ≤ 100 000), sort from a fixed map, default `updated_at desc` | The default sort is served by `companies_ws_updated_idx (workspace_id, updated_at desc, id)`. Deep OFFSET pages get slower by construction |
| `contacts-page` | Same shape, with its own search expression | Same OFFSET cost; check the sort column has a leading `workspace_id` index |
| `board` | Open opportunities plus company fields, grouped | Reads a lot in one statement by design; watch row width, not just rows |
| `dashboard` | Several counts in one call | Counts over a workspace are index-only only if the predicate matches an index prefix |
| `global-search` | `like '%term%'` over normalized text | A leading-wildcard match cannot use a btree index. Adding a term-length guard is cheaper than adding an index that will not be used |
| `competitor-*` | Aggregations over `competitor_*` tables | Group-bys on normalized expressions recompute per row |
| `channel-feeds` due list | `next_attempt_at` where `direction = 'in'` | Served by the partial index `channel_feeds_due_idx` |

Two filters in the companies page deserve their own warning. The region filters and the property-type filter apply `lower(regexp_replace(translate(...)))` to the column, which makes the predicate non-sargable: no index on the raw column can serve it. If one of those becomes slow, the fix is a stored normalized column with its own index, added through `database-schema-design` — not another expression index guessed at.

## Implementation guidelines

### Measuring

1. Get the statement the handler actually sends. Read the handler, do not reconstruct the SQL from the screen.
2. Run it on a disposable database with a realistic row count. An empty schema gives a plan that means nothing.
3. `EXPLAIN (ANALYZE, BUFFERS)` it. Read: rows estimated versus actual, which index was chosen, whether the sort spilled, whether the filter ran as a filter (after the scan) rather than an index condition. The planner's `rows` is the number a node emits, not the number it reads, so a filter applied above a scan hides in the estimate. [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html)
4. Compare against the index list for that table from the catalog.
5. Only then propose an index, and name the query it serves.

The API already records `crm_api_duration_seconds{action}` (`docs/deployment/observability.md`). If a screen is slow in production, that histogram says whether the database is the slow part before you guess.

### Index rules

- Every index starts with `workspace_id` when the query is tenant-scoped. A leading column that is not the tenant cannot serve a tenant-scoped scan.
- Column order follows the query: equality columns first, then the range or sort column.
- Add `id` as the final column when the sort needs a deterministic tie-breaker, the way `companies_ws_updated_idx` does.
- Prefer a partial index for a conditional hot path (`where resolved_at is null`) over a wider index.
- An index for a filter that matches most of the table will not be used. Say so instead of adding it.
- Every index costs writes. A new index on a write-heavy table needs a reason beyond "this column is filtered on".
- Do not add a GIN index speculatively for JSONB; nothing in this schema has one, and a plan should justify the first.

### Pagination

- New list paths use keyset pagination, the way `buildKeysetCursorPredicate` and the companies/contacts cursors do, with `id` as the tie-breaker.
- OFFSET paging stays where it already is, but its cost grows with the page number. If a screen needs deep pages, say so and propose keyset rather than tuning the OFFSET.
- The generic `query` action takes `startAfter`; prefer it over `offset` in new code.

### Connection and pool

- Four connections per instance is a hard ceiling. A handler that opens several statements in parallel per request can exhaust it under concurrency; measure with `crm_db_errors_total` and connection timeouts.
- Long transactions hold a connection. Keep a transaction to the statements that must be atomic.
- A pool `error` is counted and logged, and the client is replaced; that is degradation, not recovery. Treat a rising `crm_db_errors_total` as an incident signal.

## Anti-patterns

- Adding an index for `like '%term%'`.
- Wrapping a column in a function inside the predicate and expecting an index to help.
- Measuring on an empty database and reporting the plan as proof.
- Parallelising subqueries per row of a page, then hitting the four-connection pool.
- Sorting on a column with no index whose leading column is the tenant.
- Treating a rising `crm_db_errors_total` as noise.

## Security considerations

- A query without a tenant predicate is both a leak and a scan. Every read path scopes by `workspace_id`, and a plan that shows a sequential scan on a tenant table is worth reading as a possible missing predicate before it is read as a missing index.
- An unbounded query is an availability risk: one caller can exhaust the four-connection pool and take the API down for every workspace. The bound is a security control, not a nicety.
- `explain (analyze)` output can contain literal values from customer rows. Do not paste it into a PR, an issue or a skill; share the shape of the plan, not the data.
- Analysis runs against a disposable database (`scripts/rig-up.sh`), never production. A load test against the live database is an outage with a stopwatch.
- An index added to a table with customer data is a copy of that data on disk. It inherits the table's retention and access rules, and it is never the place to store a value the table itself does not hold.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| The query is fast | `EXPLAIN (ANALYZE, BUFFERS)` on a realistic disposable database, before and after |
| The index is used | The plan names it |
| The index is justified | The query, the filter selectivity, and the write cost it adds |
| Pagination is bounded | The page size and depth the handler enforces |

Never report a performance improvement from reading the SQL. Report the plan.

- The plan was captured before and after, on a database with realistic row counts, and both are recorded.
- The structural guards still pass: `src/lib/performance.guard.test.ts` (ten assertions, including single-round-trip bootstrap and the coalesced token verification).
- Any new index is covered by the migration that creates it and by `check:db-counts` if a count changed.

## Definition of done

The change is done when the plan is recorded, the query is bounded, the index (if any) names its query, and every box below is true.

- [ ] The statement comes from the handler, not from a reconstruction.
- [ ] The plan was read on a database with rows.
- [ ] The index, if new, starts with `workspace_id`, matches the filter and sort order, and is named.
- [ ] No index was added for a leading-wildcard or expression filter that cannot use it.
- [ ] The page size and depth are bounded in the handler.
- [ ] The change does not multiply statements per request against a pool of four.
- [ ] The metric that would show a regression is named.

## External references

- Reading a plan, and why the estimated `rows` is not the rows read: [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html)
- What a pooler does to a session, which is why per-request statement counts matter here: [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)

## Related skills

`neon-postgres`, `database-schema-design`, `database-operations`, `backend-api`.
