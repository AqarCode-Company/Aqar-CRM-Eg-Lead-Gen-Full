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

## Tenant identity in a multi-app frontend

**Current baseline:** one Vercel project and the central Express/Vercel API adapters serve the frontend; the tree has no `apps/`, `packages/`, or shared tenant-context package. Tenant identity is currently derived in the central server handlers from the verified token.

**Target after #203 and the seven-app deployment phase land:** the proposed seven independently deployed apps share the central backend and database, so the isolation question moves to each app's edge as well as remaining in the API. This target is not implemented until the app/package topology and shared tenant-context package exist in the tree.

- **One source of tenant identity, and it is the server's.** Workspace identity is derived by the single server-side verifier in `api/_lib` from the verified token, and it is not a value the browser supplies, stores or overrides. `packages/tenant-context` carries UI context only, which workspace the interface is showing, and never derives, establishes or vouches for identity.
- **No client-provided scope, ever.** `workspace_id`, `owner_id` and any equivalent field from the request body, a header, a cookie or a route segment are inputs to be checked against the verified principal, not values to trust.
- **No tenant state held across requests.** Serverless instances are reused: module-level mutable state that caches a workspace, a client or a pool must be keyed by workspace or not exist. A cache that survives a request is how one tenant's data reaches another.
- **An app cannot widen a scope it does not own.** A journey app reads its own domain and calls the owning domain's contract for anything else; it does not gain read access to another domain's tables because the user navigated there.
- **Isolation is tested per app.** Each extracted app keeps negative cases for its own entry points — a foreign identifier in a path, a body field, a query filter and an uploaded file — in addition to the database suite that proves the schema refuses the write.
- **A shared component is not a trust boundary.** Hiding a control in a shared UI package hides nothing; the handler behind it re-derives the workspace on every call.
