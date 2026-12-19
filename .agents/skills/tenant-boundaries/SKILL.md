---
name: tenant-boundaries
description: Review or change Aqar CRM workspace isolation, record authorization, or cross-entity relationships.
---
# Tenant Boundaries
Trace authenticated identity to workspace membership, lookups, joins, writes, imports, callbacks, jobs and deletes. Isolation is a server/database invariant, never a UI filter. Ensure updates cannot change ownership, upserts cannot reassign tenants, joins are tenant-scoped, and every referenced record belongs to the workspace. Review specialized APIs/imports in addition to generic CRUD. Include negative PostgreSQL cases for cross-workspace reads, updates, upserts, relationship assignment and deletes that apply. Do not repair historical records or add constraints before reviewing the read-only integrity audit and migration plan.
