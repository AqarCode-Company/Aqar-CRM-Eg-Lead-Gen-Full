---
name: tenant-boundaries
description: Review or change Aqar CRM workspace isolation, record authorization, or cross-entity relationships.
---
# Tenant Boundaries
Trace authenticated identity to workspace membership, lookups, joins, writes, imports, callbacks, jobs and deletes. Isolation is a server/database invariant, never a UI filter. Ensure updates cannot change ownership, upserts cannot reassign tenants, joins are tenant-scoped, and every referenced record belongs to the workspace. Review specialized APIs/imports in addition to generic CRUD. Include negative PostgreSQL cases for cross-workspace reads, updates, upserts, relationship assignment and deletes that apply. Do not repair historical records or add constraints before reviewing the read-only integrity audit and migration plan.


## Child records and historical rows
For every parent-owned child table, scope reads, joins, aggregates, updates and deletes by both the parent relationship and workspace. Do not assume a correct parent lookup makes a child query safe. On conflict, never overwrite tenant ownership from `excluded.workspace_id`; ensure the conflict key and update predicate preserve the existing tenant. Test malformed legacy cross-workspace children explicitly, because existing rows may predate current constraints.


## Retry and conflict ownership
Trace every retry, resume, deduplication and upsert path independently from the initial request. Scope a child result by workspace plus its parent/run key. For conflict updates, preserve the existing workspace and require an ownership predicate; a zero-row update means the write was not accepted. Never expose a foreign prior result or count a skipped conflict as a successful write.

## Workspace-qualified foreign keys, and the inventory that must stay in sync

A foreign key that references `id` alone can join two tenants: a valid row can point at another workspace's parent. The database-level fix is the composite key this repository already uses: `unique (workspace_id, id)` on the parent, then `foreign key (workspace_id, <column>) references <parent>(workspace_id, id)`. Migrations `0025`–`0030` are the pattern: add each constraint `NOT VALID`, prove the historical rows satisfy it with `scripts/audit-tenant-integrity.mjs`, then validate it in a later migration. Twenty-one composite foreign keys exist today; a new relationship that needs one follows the same route rather than a plain `id` reference.

The generic write path keeps its own inventory in `api/_lib/db.ts` (`WRITE_RELATIONSHIPS`) and `scripts/audit-tenant-integrity.mjs` keeps a third copy in `applicationRelationships`. A relationship added to one and not the others is a hole. Before reporting a relationship change, check all three.

## Read-only first

`scripts/audit-tenant-integrity.mjs` opens a `repeatable read, read only` transaction and reports aggregate counts only: orphans, cross-workspace rows, soft-deleted or inactive parents, cross-company rows, and the domain rules. It refuses a remote host without `sslmode=verify-full`. Run it before proposing any constraint, repair or cleanup, and record its counts as the baseline.
