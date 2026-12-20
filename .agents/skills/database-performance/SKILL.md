---
name: database-performance
description: Diagnose or prevent slow Aqar CRM database work — query plans, indexes, pagination, pool limits and the known hot paths.
---

# Database performance

How to make a query fast here, and how to prove it. Measure first; the repository has real evidence tools and a small pool, so guesses cost more than they usually do.

## When to use

A slow screen or action, a new read path, a new filter or sort, a large table, pagination, a missing or unjustified index, or a query you cannot explain the plan of.

## When not to use

Choosing a table shape (`database-schema-design`), or a schema change that is not about access paths (`database-migrations`).

## What constrains performance here

| Fact | Value | Consequence |
| --- | --- | --- |
| Pool | `max: 4` per server instance, idle 30s, connect timeout 10s (`api/_lib/db.ts` `getPool`) | Four concurrent statements per instance. A handler that fans out subqueries over a page multiplies that. Parallel serverless instances do not share the pool |
| Generic read cap | `MAX_LIMIT = 5000` (`db.ts`) | A single request can ask for a lot; the page handlers cap lower |
| Indexes | 213 in total; 11 on `companies`; 10 partial indexes; **no GIN, no BRIN** | JSONB and array filters have no index that can serve them today |
| Partitioning | None | Table size grows with tenant count, not per tenant |
| Triggers / functions | Three triggers on the workflow definition tables and the two functions behind them (`0036`, decision D-009); none elsewhere | No hidden per-row work on any hot path; the only triggers fire on the cold definition tables, once per version or stage row written |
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

## Measuring

1. Get the statement the handler actually sends. Read the handler, do not reconstruct the SQL from the screen.
2. Run it on a disposable database with a realistic row count. An empty schema gives a plan that means nothing.
3. `EXPLAIN (ANALYZE, BUFFERS)` it. Read: rows estimated versus actual, which index was chosen, whether the sort spilled, whether the filter ran as a filter (after the scan) rather than an index condition. The planner's `rows` is the number a node emits, not the number it reads, so a filter applied above a scan hides in the estimate. [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html)
4. Compare against the index list for that table from the catalog.
5. Only then propose an index, and name the query it serves.

The API already records `crm_api_duration_seconds{action}` (`docs/observability.md`). If a screen is slow in production, that histogram says whether the database is the slow part before you guess.

## Index rules

- Every index starts with `workspace_id` when the query is tenant-scoped. A leading column that is not the tenant cannot serve a tenant-scoped scan.
- Column order follows the query: equality columns first, then the range or sort column.
- Add `id` as the final column when the sort needs a deterministic tie-breaker, the way `companies_ws_updated_idx` does.
- Prefer a partial index for a conditional hot path (`where resolved_at is null`) over a wider index.
- An index for a filter that matches most of the table will not be used. Say so instead of adding it.
- Every index costs writes. A new index on a write-heavy table needs a reason beyond "this column is filtered on".
- Do not add a GIN index speculatively for JSONB; nothing in this schema has one, and a plan should justify the first.

## Pagination

- New list paths use keyset pagination, the way `buildKeysetCursorPredicate` and the companies/contacts cursors do, with `id` as the tie-breaker.
- OFFSET paging stays where it already is, but its cost grows with the page number. If a screen needs deep pages, say so and propose keyset rather than tuning the OFFSET.
- The generic `query` action takes `startAfter`; prefer it over `offset` in new code.

## Connection and pool

- Four connections per instance is a hard ceiling. A handler that opens several statements in parallel per request can exhaust it under concurrency; measure with `crm_db_errors_total` and connection timeouts.
- Long transactions hold a connection. Keep a transaction to the statements that must be atomic.
- A pool `error` is counted and logged, and the client is replaced; that is degradation, not recovery. Treat a rising `crm_db_errors_total` as an incident signal.

## Validation

| Claim | Evidence |
| --- | --- |
| The query is fast | `EXPLAIN (ANALYZE, BUFFERS)` on a realistic disposable database, before and after |
| The index is used | The plan names it |
| The index is justified | The query, the filter selectivity, and the write cost it adds |
| Pagination is bounded | The page size and depth the handler enforces |

Never report a performance improvement from reading the SQL. Report the plan.

## Review checklist

- [ ] The statement comes from the handler, not from a reconstruction.
- [ ] The plan was read on a database with rows.
- [ ] The index, if new, starts with `workspace_id`, matches the filter and sort order, and is named.
- [ ] No index was added for a leading-wildcard or expression filter that cannot use it.
- [ ] The page size and depth are bounded in the handler.
- [ ] The change does not multiply statements per request against a pool of four.
- [ ] The metric that would show a regression is named.

## Common failure modes

- Adding an index for `like '%term%'`.
- Wrapping a column in a function inside the predicate and expecting an index to help.
- Measuring on an empty database and reporting the plan as proof.
- Parallelising subqueries per row of a page, then hitting the four-connection pool.
- Sorting on a column with no index whose leading column is the tenant.
- Treating a rising `crm_db_errors_total` as noise.

## External references

- Reading a plan, and why the estimated `rows` is not the rows read: [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html)
- What a pooler does to a session, which is why per-request statement counts matter here: [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)

## Related skills

`neon-postgres`, `database-schema-design`, `database-operations`, `backend-api`.
