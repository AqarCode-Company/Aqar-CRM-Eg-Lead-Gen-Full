---
name: database-migrations
description: Author, review, replay or apply an Aqar CRM SQL migration in db/migrations, including backfills and production safety.
---

# Database migrations

The procedure for changing the schema. The policy behind it is `docs/architecture/migration-compatibility-strategy.md`; this skill is the steps.

## When to use

Adding or changing anything in `db/migrations`, writing a backfill, replaying the chain, preparing a production schema change, or reviewing a migration someone else wrote.

## When not to use

Deciding what the schema should be (`database-schema-design`), or a data repair on live rows. A repair is a separate approved operation, not a migration.

## How migrations work here

| Fact | Value |
| --- | --- |
| Files | `db/migrations/NNNN_description.sql` plus a paired `NNNN_description.down.sql` |
| Current range | `0000`–`0036`, 37 up files, every one paired. Recount `main` and every open branch before choosing a number: a number held by an unmerged branch leaves a gap that closes on merge, and a gap on `main` itself is a mistake |
| Ordering | Lexical by file name. The runner sorts; there is no manifest |
| Runner | `scripts/apply-migrations.mjs` |
| Ledger | `crm.schema_migrations(version, applied_at, note)`; the ledger row commits in the same transaction as the migration |
| Concurrency | `pg_advisory_xact_lock(811194, 1)` then a version re-check, which is what makes concurrent runs safe behind a Neon transaction pooler |
| Dry run | `node scripts/apply-migrations.mjs --dry-run` lists pending migrations and writes nothing, including when the ledger does not exist. CI proves this on a fresh database |
| Down files | Never applied by the runner. Destructive. `0000_base_schema.down.sql` refuses while `crm.companies` has rows, then drops the whole `crm` schema |
| Snapshot | `db/schema.sql` (34 tables) is not the schema and is not applied by CI. Do not edit it expecting a schema change |
| Counts are checked | `node scripts/check-db-counts.mjs` (`npm run check:db-counts`) reads `db/migrations/` and holds every stated range, up-file count and table count in the docs and these skills to the tree. It also fails on an unpaired file and on a gap in the run from `0000`. Do not fix a red count by editing the number alone: run the script, and if a document stopped matching its pattern, update the pattern in the script in the same commit |
| Production | `.github/workflows/db-migrations.yml`: manual dispatch, `main` only, host pinned, `APPLY` confirmation, one concurrency group, `DATABASE_URL` from an Actions secret |

## Writing a migration

1. **Read the last two migrations.** Copy their shape: header comment explaining why, `create table if not exists`, explicit constraint names, `-- Rollback:` line.
2. **Number it from the target database's ledger, not from the repository.** Read `select version from crm.schema_migrations order by 1` on the database the migration will run against, then take the next free number. A branch that numbered itself `0030`–`0032` while `main` already carried `0030_validate_workspace_qualified_fks` produced two different `0030`s, one of them already applied in production; the branch was renumbered to `0031`–`0033`, never the database. Never reuse or reorder an applied number.
3. **Keep it additive.** New tables, new nullable columns, new indexes. A column that must be `not null` arrives nullable with a backfill, or with a safe default, and becomes `not null` in a later migration.
4. **Stage a constraint instead of blocking a table.** The repository's own pattern for a new foreign key on live data is migrations `0025`–`0030`: add it `NOT VALID`, prove the historical rows satisfy it with the read-only audit, then `validate constraint` in a later migration. Follow it. The reason is the lock: `ADD CONSTRAINT` without `NOT VALID` scans the table and blocks concurrent updates until it commits, while `VALIDATE CONSTRAINT` takes only `SHARE UPDATE EXCLUSIVE` (and `ROW SHARE` on the referenced table) because new rows are already being checked. `NOT VALID` is allowed for foreign key and check constraints only, and a constraint left unvalidated is a permanent blind spot: new writes are checked and old rows are not. [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html)
5. **Name every constraint and index** using the patterns in `database-schema-design`.
6. **Write the down file** and be honest in it. If the inverse is destructive, say so in the header the way `0000` does, and refuse to run when the table still holds rows.
7. **No data repair in a schema migration.** A backfill is its own migration, batched, idempotent and observable (see the strategy document's rules).
8. **State the conflict target and its mutable columns** for any table whose writer upserts. A migration that adds a natural key is also deciding which columns a later write may change, and the tenant column is never one of them.
9. **Never rewrite an applied migration.** A mistake gets a new migration that corrects it.

## Before you pick a number and a table name

The ledger on the target database settles the number, and the open branches settle the table. Both checks cost a minute and both failures are quiet.

- **Two branches can number themselves the same version.** On 2026-12-20 three open pull requests all carried a `0034`: the ideas domain, the workflow foundation and the workflow definitions, while `main` already had `0035`. Read `git ls-tree` on every open branch, not only on `main`, and take a number nobody else holds.
- **Two branches can create the same table with different columns.** The workflow foundation and the workflow definitions both created `crm.workflow_templates` and three siblings, with `template_key` vs `key` and `version_no` vs `version_number`. `create table if not exists` makes the second create a silent no-op, and the failure surfaces one statement later as a missing column on that branch's own index. A table name is a shared resource across branches the same way a version number is.
- **A renumbering that misses the header is not finished.** A file named `0034_workflow_definitions.sql` whose first line says `0035` tells the next reader two different things.

## Renumbering a branch

Renumbering is a rename plus a sweep, not a rewrite. When a number is already applied anywhere that matters, the branch moves:

1. Rename both files of each affected migration, keeping the pairing and the description.
2. Point each header comment at its own number; the header is the first thing the next reader trusts (`645a5ff`).
3. Update every statement that names a range or a specific version: `README.md`, `docs/README.md`, `docs/database/overview.md`, `docs/architecture/migration-compatibility-strategy.md`, `docs/database/current-state-assessment.md`, `docs/database/migration-object-inventory.md`, and code comments that cite a number.
4. Grep the repository for both the old numbers and the old range before pushing. A stale range in a document is how the next branch picks the wrong number again.
5. Re-run the replay and the dry run after the rename, because the runner orders by file name.

## Replay before you claim anything

```bash
# a disposable server, never a database that matters
node scripts/apply-migrations.mjs --dry-run   # pending list, no writes
node scripts/apply-migrations.mjs             # apply the chain
node scripts/apply-migrations.mjs             # run again: must apply nothing
node scripts/audit-tenant-integrity.mjs       # read-only integrity, aggregate counts
```

The chain must rebuild from empty. `0000` is a `pg_dump` reconstruction that no-ops when `crm.companies` already exists, so a replay on an empty database is the only proof that a fresh environment can be created from the repository at all.

## Backfills

- Bounded batches with a checkpoint; safe to rerun; never overwrite a newer write.
- Reconcile after each batch: counts, null rates, key hashes, foreign-key integrity.
- Keep both shapes writable for the whole compatibility window; a backfill is not synchronisation.
- Remove the old shape in a separate approved migration after proving no writer remains.

## Applying to production

1. Review the exact pending list from the dry run — not "the migrations", the named versions.
2. Confirm a usable backup or a written forward-recovery plan. `docs/database/backup-restore.md` says the policy is not the proof; the restore is.
3. Run the manual workflow on `main`, mode `apply`, with the `APPLY` confirmation.
4. Verify the ledger and the object counts afterwards; the runner prints `crmTables`.
5. Record what ran and when in the change's report.

## Validation

| Claim | Evidence |
| --- | --- |
| The chain is valid SQL | A full replay on a fresh disposable database |
| Nothing is pending | `--dry-run` output |
| The dry run is read-only | `scripts/verify-migrations-dry-run.mjs` (CI runs it) |
| The schema is what you think | The catalog: tables, columns, constraints, indexes for the objects you touched |
| Data still satisfies the constraint | `scripts/audit-tenant-integrity.mjs` before validating it |
| Rollback works | The down file run on a disposable database, and what it destroyed recorded |

## Review checklist

- [ ] The next number, no gaps, no reuse.
- [ ] The number was chosen from the target database's `crm.schema_migrations` ledger, not from the highest file in the branch.
- [ ] A renumbered branch updated its headers, its documentation ranges and its code comments together.
- [ ] Additive or explicitly staged; no `drop` of a column or table that code still uses.
- [ ] Every new constraint and index named.
- [ ] New foreign keys on live data added `NOT VALID`, with a validation migration planned.
- [ ] Down file present, accurate, and refusing where destruction would be silent.
- [ ] The chain replayed from empty, and the second run applied nothing.
- [ ] The integrity audit run and clean, or its findings recorded.
- [ ] `db/schema.sql` untouched.
- [ ] No credential, connection string or customer data in the file.

## Common failure modes

- Editing `db/schema.sql` and expecting the schema to change.
- A `not null` column added to a table with rows, in one step.
- A foreign key added `NOT VALID` and never validated, so new rows are checked and old ones are not — and everyone forgets which.
- A down file that drops a table with data and says nothing.
- A backfill inside the same migration as the DDL, so a failure leaves both half-applied.
- Applying by hand to a database instead of through the workflow, so the ledger no longer describes the schema.
- Trusting a document that says the chain ends at `0024`.
- Numbering from the highest file in the branch while `main` moved on, so two migrations share a version and one of them is already applied in production.
- Renaming a migration and leaving its header comment, a README range or a code comment pointing at the old number.

## Changing a shape, not just adding one

A column that changes type, or a table that moves, is a different problem from an additive migration, and the policy document's expand-and-contract rule is the pattern: expand (both shapes writable), migrate (backfill and move writers), contract (remove the old shape in a separate approved migration). The three phases exist so that a code release can land in any of them without a coordinated deploy, which is the situation here: Vercel deploys the API and the client independently of the migration workflow. [Parallel change / expand and contract](https://martinfowler.com/bliki/ParallelChange.html)

## External references

- `NOT VALID`, `VALIDATE CONSTRAINT` and the locks each takes: [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html)
- A composite foreign key needs a unique constraint on the referenced columns: [PostgreSQL 16, constraints](https://www.postgresql.org/docs/16/ddl-constraints.html)
- Expand and contract as three releaseable phases: [Parallel change](https://martinfowler.com/bliki/ParallelChange.html)
- Branching and restore on the host: [Neon branching](https://neon.com/docs/introduction/branching) — a branch is a copy-on-write clone that starts with its parent's data, which is why a branch is not a restore proof (see `database-operations`).

## Related skills

`neon-postgres`, `database-schema-design`, `database-testing`, `database-operations`, `tenant-boundaries`.
