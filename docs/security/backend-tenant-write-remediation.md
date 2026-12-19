# Generic write tenant-boundary remediation

**Findings:** BE-01 and BE-02 from the Phase 0 backend referential-integrity audit.
**Scope:** Generic PostgreSQL `update`, `set`, and `delete` operations in `api/_lib/db.ts`.
**Out of scope:** Campaign target validation (BE-03/BE-04), relationship validation (BE-05), schema-wide composite foreign keys, and unrelated authorization changes.

## Security invariants

1. Ownership fields (`workspace_id` / `owner_id`, including `ownerId`) are never persisted from caller input. A legacy client may echo the authenticated UID; matching values are ignored, while mismatches are rejected. The server derives tenant identity from the verified identity/API token.
2. ID-scoped `users` and `workspaces` records are self-only: generic writes cannot target another user's ID.
3. The demo/read-only flag is server-controlled and cannot be changed through generic workspace writes.
4. ID-scoped `users` and `workspaces` rows cannot be deleted through the generic write API; lifecycle deletion requires a dedicated server-side flow.
5. An `update` continues to include the authenticated workspace predicate in its `WHERE` clause.
6. A generic `set` against a workspace-scoped collection may update an existing ID only if the stored row already belongs to the authenticated workspace.
7. A cross-workspace ID collision returns a conflict and leaves the original row unchanged.
8. Same-workspace upsert behavior remains supported, including legacy `ownerId` echoes that match the authenticated UID.

## Implementation

- Mismatched ownership values are rejected with `IMMUTABLE_OWNERSHIP_FIELD`; matching legacy echoes are ignored and never persisted.
- Workspace-scoped upserts use a tenant-qualified conflict update predicate: `WHERE crm.<table>.workspace_id = excluded.workspace_id`.
- The statement returns the affected ID. A conflict that belongs to another workspace returns no row and is converted to HTTP 409 (`WORKSPACE_CONFLICT`).
- Ownership is never included in the mutable conflict assignment list.

## Generic delete lifecycle policy (BE-08)

The BE-08 implementation in this branch removes generic physical deletion as a default behavior:

- Workspace-scoped tables with `is_deleted` are soft-deleted; optional `deleted_at` and `updated_at` timestamps are updated when present.
- Soft-delete transitions are idempotent and write a minimal audit event in the same transaction.
- `saved_views` is the only generic hard-delete exception because it is disposable presentation configuration; its deletion is audited.
- Attachments, import history, API tokens, audit history, identity/workspace records, and other non-soft-delete tables are refused by the generic delete path and require dedicated lifecycle handlers.
- Cross-workspace IDs remain no-ops under the authenticated workspace predicate and cannot generate audit events.

The policy and outstanding dedicated workflows are documented in [Generic Delete Lifecycle Policy](generic-delete-lifecycle-policy.md). This change does not define retention periods, perform data purges, or claim completion of account offboarding, object-storage cleanup, or provider data-deletion fulfillment.

## PostgreSQL regression coverage

`tests/integration/dbTenantBoundary.postgres.test.ts` runs against a dedicated disposable PostgreSQL database and exercises the real `executeWriteOps` implementation:

- BE-01: rejects mismatched `workspaceId`, `workspace_id`, `ownerId`, and `owner_id` update payloads; verifies owner and business data remain unchanged.
- BE-02: workspace B cannot take over workspace A's existing ID; verifies the original owner and data remain unchanged.
- ID-scope isolation: a user cannot update another user's or workspace's ID-scoped record.
- Demo protection: a demo workspace cannot clear its server-controlled read-only flag through generic writes.
- Lifecycle protection: generic delete operations cannot remove `users` or `workspaces` rows, including the caller's own row.
- Compatibility: same-workspace update and upsert still work when the legacy client echoes the authenticated `ownerId`.

The dedicated GitHub Actions workflow provisions PostgreSQL 16 and runs `bun run test:postgres`. The test refuses non-local database hosts and database names that do not end in `_test`; it recreates the `crm` schema only inside that disposable test database.

## Acceptance gates

- [ ] PostgreSQL integration workflow passes.
- [ ] Full unit suite passes.
- [ ] TypeScript client and server checks pass.
- [ ] Review confirms no caller-controlled tenant ownership assignment remains in generic write paths.
- [ ] BE-01 and BE-02 are closed only after CI evidence is green.