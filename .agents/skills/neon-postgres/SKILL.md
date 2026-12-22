---
name: neon-postgres
description: Entry point for every Aqar CRM database task - schema, SQL, migrations, queries, constraints, indexes, transactions, data access, integrity, database tests, performance and recovery - routing to the specialist that owns the procedure.
---

# PostgreSQL on Neon — primary database skill

## Purpose and scope

This is the entry point for database work. It routes to a specialist skill, states the invariants that are not negotiable, and gates the review. The procedures live in the specialists; do not restate them here. It owns the routing decision and the invariant list, and it owns nothing that a specialist already owns in detail: `database-schema-design` owns the shape, `database-migrations` the file and the replay, `database-performance` the access path, `database-operations` the recovery and retention, `database-testing` the suites, `tenant-boundaries` the isolation model.

## When to activate

Any task that touches: a table or column, SQL, a migration, a query, a constraint, an index, a transaction, a data-access module, workspace isolation, a database test, query performance, data cleanup, backup or restore.

Read this skill even when the task only reads the database and looks trivial. Most defects this repository has had were in a write path that looked trivial.

Not for: Pure UI work with no persistence change, a provider integration that stores nothing, and documentation edits that make no claim about the schema. If you are unsure whether the task touches the database, it does.

## Required investigation (Step 0, before planning)

1. Read `docs/database/architecture-map.md`: the layers, the action surface, the table-ownership map, and where each kind of answer lives.
2. Read `docs/database/discovery.md` for the verified profile: text ids, `workspace_id` on every owned table, one pool of four connections, a custom migration runner. Its counts (79 tables plus one view at `0030`, 80 plus the view after `0034`) are a replay snapshot, and the file says where the replay stops: treat every number in it, in this skill and in `database-schema-design` as a snapshot with a version attached, and re-measure with a replay before you quote one as current.
3. Establish the schema from `db/migrations/**`. Never from `db/schema.sql` — it is a 34-table snapshot, not the schema.
4. Find the module that owns the table in `architecture-map.md` §4. A table named by several modules is a cross-module change.
5. Check whether the generic write path already enforces what the task needs: `api/_lib/db.ts` `WRITE_RELATIONSHIPS` and `validateWriteRelationships`.
6. Check the documentation register (`docs/database/documentation-register.md`) before trusting a document; several carry stale counts.

## Engineering principles

The invariants below are not negotiable, and they are the reason this skill exists as an entry point rather than as a table of contents.

1. **Tenant identity is derived, never supplied.** `workspace_id` comes from the verified Firebase UID or the `aqc_` token's workspace. A client-supplied workspace or owner field is refused, not honoured.
2. **Every owned table carries `workspace_id`.** A table without it can only be justified as a global table with an admin-only writer, the way `crm.website_pricing_*` is.
3. **Cross-table relationships are workspace-qualified.** A foreign key that references only `id` can join two tenants; use the composite `(workspace_id, id)` pattern from migrations `0025`–`0030`.
4. **Values are parameterised; identifiers come from an allow-list.** No string-built SQL with request data, and no table or column name taken from a request.
5. **Ownership is immutable and an upsert must not adopt.** A conflict update carries `where <table>.workspace_id = excluded.workspace_id` and a zero-row result is a refusal. It also never *assigns* `workspace_id` or another ownership column: only mutable columns belong in the `do update set`.
6. **Deletion follows the lifecycle.** Soft delete when the table has `is_deleted`; hard delete only where the policy allows it; otherwise the domain handler owns it.
7. **Nothing destructive runs without an approved plan.** No `DROP`, no down migration, no data repair against a database that matters. Down migrations are for disposable databases only.
8. **Credentials stay out of source, logs and output.** Never print or paste `DATABASE_URL`. Never point a script at production for a test.
9. **A skipped suite is not a pass.** A green run whose database suites skipped proves nothing; the repository already fails CI for it.
10. **An audit row commits with the change it records.** A path that bypasses the generic executor writes its own row, in the same transaction, or `crm.audit_logs` has a hole exactly where the change was most sensitive.

## Routing matrix

| Task | Load next |
| --- | --- |
| Add or change a table, column, constraint, index or id strategy | `database-schema-design`, then `database-migrations` |
| Write or change SQL in a handler, or a new query path | `backend-api`, and `database-performance` for a read path |
| Author a migration, backfill, or a schema change that must ship safely | `database-migrations`, then `database-testing` |
| Workspace isolation, cross-tenant risk, ownership fields, upserts, relationship validation | `tenant-boundaries`; add `security-review` when the path is exploitable |
| A slow screen, a large table, pagination, a missing or unjustified index | `database-performance` |
| Database tests, fixtures, a suite that skipped, a disposable database | `database-testing` |
| Backup, restore, connection errors, pool exhaustion, an incident | `database-operations` |
| Review a database diff | `code-review`, plus `security-review` and `tenant-boundaries` when the diff touches isolation |
| A new product entity or a new table for an idea | `domain-modeling` first, then `database-schema-design` |
| Data cleanup, retention, PII, a deletion request | `database-operations`, plus `security-review` |

## Implementation guidelines

### Workflow

1. **Discover.** Run Step 0. Name the tables, the module and the existing enforcement.
2. **Design or route.** Load the specialists the matrix names. Do not design from memory.
3. **Implement narrowly.** One coherent change. If the change needs a new table, the ownership and lifecycle come first.
4. **Validate.** Use the validation section below; run the narrowest meaningful check and record the command and its result.
5. **Review.** Run the checklist. Then hand the diff to a reviewer who did not write it.
6. **Report.** State what changed, what ran, what the result was, and what remains unverified.

### Migration safety

- `--dry-run` is strictly read-only, including when the ledger table does not exist. CI proves this on a fresh database.
- Runners serialise on `pg_advisory_xact_lock(811194, 1)` and re-check the version after acquiring it; that is what makes concurrent runs safe behind a Neon transaction pooler.
- Production migrations run only from the manual `main` workflow with a rotated `DATABASE_URL` secret, after reviewing the exact pending list and confirming a usable backup or forward-recovery plan.
- Down migrations are never applied by the runner. Treat every one as destructive.

## Anti-patterns

- Editing `db/schema.sql` and believing the schema changed. CI applies migrations only.
- Adding a table without `workspace_id`, then relying on the screen to filter.
- A foreign key on `id` alone that lets a row reference another tenant's parent.
- `on conflict (id) do update` without an ownership predicate: it reassigns a foreign row.
- A specialized handler re-implementing generic behaviour with fewer checks.
- OFFSET pagination on a large table where the repository already uses keyset pagination elsewhere.
- Trusting a document that says the chain ends at `0024`, or a 78-table count.
- Reporting a green suite that skipped because `TEST_DATABASE_URL` was unset.
- Choosing a migration number from the branch instead of the target database's `crm.schema_migrations` ledger, so two migrations share a version and one is already applied in production.
- A seed that writes a child before its parent, or re-parents a row across a level, so first sign-in for a new workspace fails on a constraint the seed never satisfied.

## Security considerations

- The tenant boundary is the security boundary, and it is enforced in the database as well as in the handler: a workspace-qualified foreign key, a `workspace_id` predicate and a write validator that refuses a foreign owner. A task that weakens one of the three is a security change even when it looks like a schema cleanup.
- One verifier decides identity. `api/_lib/db.ts` keeps `verifyIdToken` private and exposes `authenticateRequest` and `ensureWorkspaceFor`; a database task never introduces a second place that decides who the caller is or which workspace they act in.
- A connection string, a password or a `DATABASE_URL` value never appears in a file, a log, a report or a skill. The production credential lives in an Actions secret and is rotated after any exposure.
- Customer rows are not test fixtures. A negative test uses synthetic ids and a disposable database (`scripts/rig-up.sh`), never a copy of production data.
- A destructive statement (`drop`, `truncate`, an unqualified `delete`, a down file) is reviewed as a destructive statement, and its blast radius is named before it runs.
- `explain` output, an audit row and a backup export all carry customer data. Share the shape, not the contents.

## Testing and validation

| Change | Minimum evidence |
| --- | --- |
| A migration | Replay the chain on a fresh disposable database; `node scripts/apply-migrations.mjs --dry-run` shows the pending list and writes nothing; record the object counts |
| A query or index | The plan for the real filter and sort shape, not a guess; the index that serves it named |
| A tenant boundary | A negative case that fails the way it should, in the PostgreSQL suite |
| Any database test | The suite ran, not skipped: `node scripts/assert-db-suites.mjs <vitest-report>` |
| A restore or backup claim | `node scripts/backup-restore-drill.mjs`, and the numbers it printed |
| A schema claim in documentation | The catalog query or the migration file that proves it |

Never write "tests pass" without the command and its output. Never describe a check you did not run.

## Definition of done

A database change is not finished until it has: the migration (or the query), the enforcement that makes it safe, the negative test that proves the enforcement, the validation evidence, and a note of what remains unverified.

- [ ] The change reads the real schema from `db/migrations`, not from a snapshot or a document.
- [ ] Every new table has `workspace_id`, a composite unique `(workspace_id, id)` when it is referenced, and a documented owner.
- [ ] Every new relationship is either a workspace-qualified foreign key or an entry in `WRITE_RELATIONSHIPS` **and** `scripts/audit-tenant-integrity.mjs`.
- [ ] No SQL is built from request-supplied identifiers; values are bound.
- [ ] The write path cannot change ownership, adopt a foreign row, or resurrect a soft-deleted parent.
- [ ] Deletion follows the lifecycle policy; the audit row is written.
- [ ] The migration is additive or explicitly staged, has a down file, and its replay was executed.
- [ ] Indexes exist for the filters and the sort that the query actually uses.
- [ ] The database suites ran, and the evidence is recorded.
- [ ] No credential, connection string, or customer data appears in code, tests, logs or the report.

## Canonical references

| Question | Source |
| --- | --- |
| Layers, action surface, table ownership | `docs/database/architecture-map.md` |
| Verified stack, counts, inventory | `docs/database/discovery.md` |
| Which document to trust | `docs/database/documentation-register.md` |
| Ownership of a domain concept | `docs/architecture/domain-ownership-matrix.md` |
| Enforced vs application-level relationships | `docs/database/relational-ownership-and-integrity-map.md` (counts stale at `0024`) |
| Generic-write relationships | `docs/security/generic-write-relationship-integrity.md`; `api/_lib/db.ts` |
| Delete policy | `docs/security/generic-delete-lifecycle-policy.md` |
| Authorization per action | `docs/security/action-level-authorization-matrix.md` |
| Migration policy | `docs/architecture/migration-compatibility-strategy.md` |
| Runner and ledger | `scripts/apply-migrations.mjs` |
| Production migration | `.github/workflows/db-migrations.yml` |
| Backup and restore | `docs/database/backup-restore.md`; `scripts/backup-restore-drill.mjs` |
| Metrics and alerts | `docs/deployment/observability.md`; `ops/alerts.json` |
| Local database | `docs/development/dev-rig.md`; `scripts/rig-up.sh` |

## Related skills

`database-schema-design`, `database-migrations`, `database-performance`, `database-testing`, `database-operations`, `tenant-boundaries`, `security-review`, `code-review`, `backend-api`, `domain-modeling`, `testing-quality`.

## External references

Primary sources, all checked against what this repository actually runs: PostgreSQL 16 on Neon, `pg` with a four-connection pool, no ORM, tenant-scoped tables with composite foreign keys. Cite one beside any rule you add from outside; a rule that holds only for a different version or topology does not belong here.

| Question | Source |
| --- | --- |
| Staged constraints, `NOT VALID`, and the lock `VALIDATE CONSTRAINT` takes | [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html) |
| Why cross-row rules are `unique`/`foreign key` and not `check`, and why a composite FK needs a unique constraint | [PostgreSQL 16, constraints](https://www.postgresql.org/docs/16/ddl-constraints.html) |
| Reading a plan | [PostgreSQL 16, using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html) |
| Why row-level security is not the isolation control here: the table owner bypasses policies unless `FORCE ROW LEVEL SECURITY`, and referential integrity checks bypass policies entirely | [PostgreSQL 16, row security policies](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) |
| Branch and restore semantics on the host | [Neon branching](https://neon.com/docs/introduction/branching) |
| What a transaction-mode pooler does not support | [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) |
| Pool topology differs by host | A long-lived Node host keeps one pool of four (`api/_lib/db.ts`, `max: 4`). A Worker cannot: a socket belongs to the request that opened it, so `runWithRequestDbPool` gives each request its own pool and closes it when the handler returns (`worker/index.ts`, #304). That multiplies connections by concurrency, so the Worker's `DATABASE_URL` must be the pooled endpoint; a direct endpoint opens up to four sessions per in-flight request | `api/_lib/db.ts`; `worker/index.ts`; `wrangler.jsonc` |
| Expand and contract for a shape change that must ship in steps | [Parallel change](https://martinfowler.com/bliki/ParallelChange.html) |

## Changing this skill

Use `skill-maintenance`. A rule added here needs a source: a migration, a handler, a test or a canonical document. Do not encode a guess, a one-off task detail, or anything from an untrusted page.
