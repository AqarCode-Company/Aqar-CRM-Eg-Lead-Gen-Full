---
name: tenant-boundaries
description: Review or change Aqar CRM workspace isolation, record authorization, or cross-entity relationships, and prove the boundary with the schema, the write path and negative tests.
---
# Tenant Boundaries

## Purpose and scope

Owns workspace isolation as a property of the server and the database: how identity becomes a workspace, how every read and write is scoped, what the schema enforces, and what proves it. It does not own the authorization model itself (`security-review`), the table shape that carries the constraint (`database-schema-design`), or the frontend journey that reaches the screen (`frontend-product-flow-architect`).

## When to activate

- Any new read, write, join, import, callback, job, retry or delete that touches workspace-owned data.
- A new relationship between entities, or a new specialized handler beside the generic write path.
- A review of a diff that touches a handler, a query, a migration with a foreign key, or a UI that filters by workspace.
- A report of one workspace seeing another's data.

## Required investigation

1. Trace authenticated identity to workspace membership: `api/_lib/db.ts` keeps `verifyIdToken` private and exposes `authenticateRequest` and `ensureWorkspaceFor`. One verifier decides both.
2. Read every path in the change: the initial request, the join, the write, the import, the callback, the job, the retry, the delete. A retry is a separate path with its own scoping.
3. Read `WRITE_RELATIONSHIPS` in `api/_lib/db.ts` and `applicationRelationships` in `scripts/audit-tenant-integrity.mjs`. A relationship is declared in three places and all three are consulted.
4. Run `scripts/audit-tenant-integrity.mjs` read-only first and record its counts as the baseline.
5. Read the composite-key pattern in migrations `0025`–`0030` before proposing a new constraint, and the `NOT VALID` then `validate` sequence in `database-migrations`.

## Engineering principles

- **Isolation is a server and database invariant, never a UI filter.** Hiding a row is not scoping a query.
- **Trace authenticated identity to workspace membership** on every path, including lookups, joins, writes, imports, callbacks, jobs and deletes.
- **Ensure updates cannot change ownership.** An update that rewrites `workspace_id` is an ownership change, and it needs the proof that makes it deliberate.
- **Upserts cannot reassign tenants**, joins are tenant-scoped, and every referenced record belongs to the workspace.
- **Review specialized APIs and imports in addition to generic CRUD.** The generic path has the guard; the specialized one is where it is usually missing.
- **Do not repair historical records or add constraints before reviewing the read-only integrity audit and migration plan.** A repair that runs before the baseline exists cannot be measured.

## Implementation guidelines

### Child records and historical rows

For every parent-owned child table, scope reads, joins, aggregates, updates and deletes by both the parent relationship and workspace. Do not assume a correct parent lookup makes a child query safe. On conflict, never overwrite tenant ownership from `excluded.workspace_id`; ensure the conflict key and update predicate preserve the existing tenant. Test malformed legacy cross-workspace children explicitly, because existing rows may predate current constraints.

### Retry and conflict ownership

Trace every retry, resume, deduplication and upsert path independently from the initial request. Scope a child result by workspace plus its parent/run key. For conflict updates, preserve the existing workspace and require an ownership predicate; a zero-row update means the write was not accepted. Never expose a foreign prior result or count a skipped conflict as a successful write.

### Workspace-qualified foreign keys, and the inventory that must stay in sync

A foreign key that references `id` alone can join two tenants: a valid row can point at another workspace's parent. The database-level fix is the composite key this repository already uses: `unique (workspace_id, id)` on the parent, then `foreign key (workspace_id, <column>) references <parent>(workspace_id, id)`. Migrations `0025`–`0030` are the pattern: add each constraint `NOT VALID`, prove the historical rows satisfy it with `scripts/audit-tenant-integrity.mjs`, then validate it in a later migration. Twenty-one composite foreign keys exist today; a new relationship that needs one follows the same route rather than a plain `id` reference.

The generic write path keeps its own inventory in `api/_lib/db.ts` (`WRITE_RELATIONSHIPS`) and `scripts/audit-tenant-integrity.mjs` keeps a third copy in `applicationRelationships`. A relationship added to one and not the others is a hole. Before reporting a relationship change, check all three.

### Read-only first

`scripts/audit-tenant-integrity.mjs` opens a `repeatable read, read only` transaction and prints one JSON object of aggregate counts. The keys that matter:

| Key | What it counts | Acceptable |
|---|---|---|
| `totals.orphanRows` | declared foreign keys whose parent row is missing | 0 |
| `totals.crossWorkspaceRows` | declared foreign keys pointing at another workspace's parent | 0 |
| `totals.softDeletedParentRows` | live children of a soft-deleted parent | 0 |
| `applicationRelationshipTotals.crossWorkspaceRows` | the same, for relationships that have no declared FK | 0 |
| `applicationConsistencyViolations` | feature consistency rules that do not hold | 0 |
| `applicationDomainViolations` | domain rules (region hierarchy, pipeline stage) that do not hold | 0 |
| `foreignKeysAudited`, `tablesDiscovered`, `applicationRelationshipsAudited` | how much the run actually looked at | non-zero, and only rising when the schema grows |

Zero is the acceptable number for every violation key. A non-zero count is a disclosure that already happened or a write path that accepted one, not a metric to trend. The three `*Audited` keys are the coverage, and they are why a clean run is read with them: an audit that inspected nothing reports zero violations for the wrong reason, so compare the coverage with the previous run rather than reading the violation counts alone. The script refuses a remote host without `sslmode=verify-full`, because an audit over an unverified connection can report a clean result about the wrong database.

Run it before proposing any constraint, repair or cleanup, and record its counts as the baseline.

### Tenant identity in a multi-app frontend

**Current baseline:** the central Express/Vercel API adapters serve the frontend, and the seven apps under `apps/` share that one API and one database. `packages/tenant-context` exists and carries UI context only. Tenant identity is derived in the central server handlers from the verified token, and no app derives or supplies it.

**Still target:** a per-app negative test for every extracted app's own entry points. The extraction is partial, and the absence of that test is the larger gap: a shared API is not the same thing as a proven boundary.

**Target topology, decided 2026-12-22 ([D-009](../../../docs/decisions/decision-log.md)):** the seven directories under `apps/` are ownership boundaries, not independently deployed apps. One deployable app runs in one Vercel project, over the central API and one database. As routes move behind each ownership boundary, tenant isolation has to hold at the app boundary as well as inside the API, and because app and package extraction is still partial, check the real route and package wiring before claiming a given boundary is live. [Deployment Overview](../../../docs/deployment/overview.md) owns the decision and its reasons; `devops-vercel` carries the deployment rule.

- **One source of tenant identity, and it is the server's.** Workspace identity is derived by the single server-side verifier in `api/_lib` from the verified token, and it is not a value the browser supplies, stores or overrides. `packages/tenant-context` carries UI context only, which workspace the interface is showing, and never derives, establishes or vouches for identity.
- **No client-provided scope, ever.** `workspace_id`, `owner_id` and any equivalent field from the request body, a header, a cookie or a route segment are inputs to be checked against the verified principal, not values to trust.
- **No tenant state held across requests.** Serverless instances are reused: module-level mutable state that caches a workspace, a client or a pool must be keyed by workspace or not exist. A cache that survives a request is how one tenant's data reaches another.
- **An app cannot widen a scope it does not own.** A journey app reads its own domain and calls the owning domain's contract for anything else; it does not gain read access to another domain's tables because the user navigated there.
- **Isolation is tested per app.** Each extracted app keeps negative cases for its own entry points — a foreign identifier in a path, a body field, a query filter and an uploaded file — in addition to the database suite that proves the schema refuses the write.
- **A shared component is not a trust boundary.** Hiding a control in a shared UI package hides nothing; the handler behind it re-derives the workspace on every call.

## Anti-patterns

- A filter applied in the UI or in TypeScript after the fetch, described as isolation.
- A correct parent lookup treated as proof that the child query is scoped.
- A `workspace_id` read from the request body, a header, a cookie or a route segment and used as the scope.
- A conflict branch that assigns `workspace_id = excluded.workspace_id` to "keep the row fresh".
- A module-level cache of a workspace, a client or a pool that survives a request.
- A relationship added to `WRITE_RELATIONSHIPS` and not to the audit's copy, or the reverse.
- A constraint proposed before the audit ran, so nobody knows how many rows it will reject.
- A cross-tenant repair performed directly against production.
- A shared UI component treated as a trust boundary because it hides a control.

## Security considerations

- This skill is the tenant half of the security boundary. A missing predicate is a disclosure, and a missing composite key is a disclosure waiting for a bug.
- `scripts/audit-tenant-integrity.mjs` refuses a remote host without `sslmode=verify-full`, and that refusal is a control: an integrity audit over an unverified connection can report a clean result about the wrong database.
- A negative test is the proof. Cross-workspace reads, updates, upserts, relationship assignment and deletes each get a case that asserts the refusal.
- Never debug a tenant problem with production rows on a screen or in a message. The audit reports aggregate counts for a reason.
- A cross-tenant defect is reported with the identifiers that were involved and the path that allowed it, to the owner of the change, not broadcast.
- A repair is an approved operation with its own migration and its own review, never a side effect of a feature branch.

## Testing and validation

- Include negative PostgreSQL cases for cross-workspace reads, updates, upserts, relationship assignment and deletes that apply. They run as their own suite against their own database: `TENANT_BOUNDARY_TEST_DATABASE_URL=postgresql://postgres@localhost:5432/security_test?sslmode=disable pnpm run test:postgres`. The suite drops and re-adds the composite constraints inside the test to simulate rows written before them, so it must not share a database with the main suite; CI creates `security_test` for exactly that reason, and a run that skipped because the variable was unset is not a pass.
- Test malformed legacy cross-workspace children explicitly, because existing rows may predate current constraints.
- Run `scripts/audit-tenant-integrity.mjs` before and after the change, and compare the counts rather than asserting they are zero.
- Confirm the three relationship inventories agree, and say which one you checked.
- For a new constraint, replay the chain from empty and prove the negative case fails without the constraint.

## Definition of done

- Every path in the change traces identity to workspace membership, and the trace is stated.
- Reads, joins, aggregates, updates and deletes are scoped by workspace and by the parent relationship where one exists.
- Every new relationship is a composite workspace-qualified foreign key or an entry in all three inventories.
- The negative cases exist and pass, the audit ran before and after, and the counts are recorded.
- No historical record was repaired and no constraint was added before the audit and the migration plan were reviewed.
- The three inventories agree, and what remains unverified is named.

## Related skills

`security-review` for the authorization model, `database-schema-design` for the constraint that carries the boundary, `database-migrations` for the staged `NOT VALID` then `validate` sequence, `database-testing` for the negative suite, `frontend-product-flow-architect` for the screen that reaches the handler.
