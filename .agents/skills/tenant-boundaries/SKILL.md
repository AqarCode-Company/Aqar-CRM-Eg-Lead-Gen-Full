---
name: tenant-boundaries
description: Review or change Aqar CRM workspace isolation, record authorization, or cross-entity relationships.
---
# Tenant Boundaries
Trace authenticated identity to workspace membership, lookups, joins, writes, imports, callbacks, jobs and deletes. Isolation is a server/database invariant, never a UI filter. Ensure updates cannot change ownership, upserts cannot reassign tenants, joins are tenant-scoped, and every referenced record belongs to the workspace. Review specialized APIs/imports in addition to generic CRUD. Include negative PostgreSQL cases for cross-workspace reads, updates, upserts, relationship assignment and deletes that apply. Do not repair historical records or add constraints before reviewing the read-only integrity audit and migration plan.


## Child records and historical rows
For every parent-owned child table, scope reads, joins, aggregates, updates and deletes by both the parent relationship and workspace. Do not assume a correct parent lookup makes a child query safe. On conflict, never overwrite tenant ownership from `excluded.workspace_id`; ensure the conflict key and update predicate preserve the existing tenant. Test malformed legacy cross-workspace children explicitly, because existing rows may predate current constraints.
