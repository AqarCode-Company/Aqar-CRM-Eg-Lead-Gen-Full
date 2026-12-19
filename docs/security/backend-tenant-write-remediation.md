# Generic write tenant-boundary remediation

**Findings:** BE-01 and BE-02 from the Phase 0 backend referential-integrity audit.
**Scope:** Generic PostgreSQL `update` and `set` operations in `api/_lib/db.ts`.
**Out of scope:** Campaign target validation (BE-03/BE-04), relationship validation (BE-05), schema-wide composite foreign keys, and unrelated authorization changes.

## Security invariants

1. A generic caller cannot write `workspace_id` or `owner_id`, using either camelCase or snake_case payload keys. The server derives tenant identity from the verified identity/API token.
2. An `update` continues to include the authenticated workspace predicate in its `WHERE` clause.
3. A generic `set` against a workspace-scoped collection may update an existing ID only if the stored row already belongs to the authenticated workspace.
4. A cross-workspace ID collision returns a conflict and leaves the original row unchanged.
5. Same-workspace upsert behavior remains supported.

## Implementation

- Ownership columns are rejected explicitly with `IMMUTABLE_OWNERSHIP_FIELD`; they are not silently ignored.
- Workspace-scoped upserts use a tenant-qualified conflict update predicate: `WHERE crm.<table>.workspace_id = excluded.workspace_id`.
- The statement returns the affected ID. A conflict that belongs to another workspace returns no row and is converted to HTTP 409 (`WORKSPACE_CONFLICT`).
- Ownership is never included in the mutable conflict assignment list.

## PostgreSQL regression coverage

`tests/integration/dbTenantBoundary.postgres.test.ts` runs against a dedicated disposable PostgreSQL database and exercises the real `executeWriteOps` implementation:

- BE-01: rejects both `workspaceId` and `workspace_id` update payloads; verifies owner and business data remain unchanged.
- BE-02: workspace B cannot take over workspace A's existing ID; verifies the original owner and data remain unchanged.
- Compatibility: same-workspace upsert still updates the row.

The dedicated GitHub Actions workflow provisions PostgreSQL 16 and runs `bun run test:postgres`. The test refuses non-local database hosts and database names that do not end in `_test`; it recreates the `crm` schema only inside that disposable test database.

## Acceptance gates

- [ ] PostgreSQL integration workflow passes.
- [ ] Full unit suite passes.
- [ ] TypeScript client and server checks pass.
- [ ] Review confirms no caller-controlled tenant ownership assignment remains in generic write paths.
- [ ] BE-01 and BE-02 are closed only after CI evidence is green.