---
name: database-migrations
description: Author, review, replay or apply an Aqar CRM SQL migration in db/migrations, including backfills and production safety, from the rules the runner and the ledger actually enforce.
---

# Database migrations

## Purpose and scope

The procedure for changing the schema. The policy behind it is `docs/architecture/migration-compatibility-strategy.md`; this skill is the steps, the checks and the evidence each claim needs. It owns the file, its number, its replay and its application. It does not own what the schema should be (`database-schema-design`), a data repair on live rows (a separate approved operation), or the lock and query behaviour of the objects it creates (`database-performance`).

## When to activate

Adding or changing anything in `db/migrations`, writing a backfill, replaying the chain, preparing a production schema change, or reviewing a migration someone else wrote.

Not for: deciding what the schema should be (`database-schema-design`), or a data repair on live rows. A repair is a separate approved operation, not a migration.

## Required investigation

1. Read the last two migrations and copy their shape: header comment, `create table if not exists`, explicit constraint names, `-- Rollback:` line.
2. Read `select version from crm.schema_migrations order by 1` on the database the migration will run against. The ledger on the target settles the number, not the highest file in the branch.
3. Read every open branch for both a version number and a table name: `git ls-tree` on each, not only on `main`. Two branches can hold the same number and can create the same table with different columns.
4. Run `node scripts/check-db-counts.mjs` before and after your change. It holds every stated range and count in the documents and skills to the tree.
5. Read the policy document (`docs/architecture/migration-compatibility-strategy.md`) for the compatibility window your change falls into.
6. Read `.github/workflows/db-migrations.yml` before preparing a production apply, because the workflow is the only supported path and it constrains what the file may assume.
7. Confirm what the runner does with the file: `scripts/apply-migrations.mjs` sorts lexically, applies `NNNN_description.sql`, never applies a down file, and commits the ledger row in the same transaction.

## Engineering principles

- **The ledger is the authority for the number, and the tree is the authority for the shape.** A number is chosen from the target database, a table name from every open branch.
- **Additive or staged, never a rewrite.** An applied migration is history; a mistake gets a new migration that corrects it.
- **Stage the constraint, then validate it.** `NOT VALID` plus a later `validate constraint` is the repository's pattern for live data, because of the lock the alternative takes.
- **A constraint left unvalidated is a permanent blind spot**, not a deferred task: new writes are checked and old rows are not.
- **No data repair inside a schema migration.** A backfill is its own migration, batched, idempotent and observable.
- **Every constraint and index is named**, using the patterns in `database-schema-design`.
- **The down file is part of the change** and is honest about what it destroys.
- **A count is checked by a script, not by memory.** When `check:db-counts` is red, run the script; do not edit the number alone.

## How migrations work here

| Fact | Value |
| --- | --- |
| Files | `db/migrations/NNNN_description.sql` plus a paired `NNNN_description.down.sql` |
| Current range | `0000`–`0077`, 78 up files, every one paired. Recount `main` and every open branch before choosing a number: a number held by an unmerged branch leaves a gap that closes on merge, and a gap on `main` itself is a mistake |
| Ordering | Lexical by file name. The runner sorts; there is no manifest |
| Runner | `scripts/apply-migrations.mjs` |
| Ledger | `crm.schema_migrations(version, applied_at, note)`; the ledger row commits in the same transaction as the migration |
| Concurrency | `pg_advisory_xact_lock(811194, 1)` then a version re-check, which is what makes concurrent runs safe behind a Neon transaction pooler |
| Dry run | `node scripts/apply-migrations.mjs --dry-run` lists pending migrations and writes nothing, including when the ledger does not exist. CI proves this on a fresh database |
| Down files | Never applied by the runner. Destructive. `0000_base_schema.down.sql` refuses while `crm.companies` has rows, then drops the whole `crm` schema |
| Snapshot | `db/schema.sql` (34 tables) is not the schema and is not applied by CI. Do not edit it expecting a schema change |
| Counts are checked | `node scripts/check-db-counts.mjs` (`pnpm run check:db-counts`) reads `db/migrations/` and holds every stated range, up-file count and table count in the docs and these skills to the tree. It also fails on an unpaired file and on a gap in the run from `0000`. Do not fix a red count by editing the number alone: run the script, and if a document stopped matching its pattern, update the pattern in the script in the same commit |
| Production | `.github/workflows/db-migrations.yml`: manual dispatch, `main` only, host pinned, `APPLY` confirmation, one concurrency group, `DATABASE_URL` from an Actions secret |
| Secret check | The workflow fails at its second step when the repo has no `DATABASE_URL` Actions secret, before checkout and before any DDL. `gh api repos/{owner}/{repo}/actions/secrets` lists what exists; the production connection lives in the owner's vault. Check it before dispatching, not after |
| Applying without the workflow | `DATABASE_URL="$(cat <vault file>)" node scripts/apply-migrations.mjs` runs the same code, the same host and the same per-migration transaction. It loses the Actions run as the audit record, so capture its stdout - the applied list and `crmTables` - and attach it wherever the record is kept |
| After an apply | Read three things, not one: `select max(version) from crm.schema_migrations`; `select conname, convalidated from pg_constraint` for every constraint the migration added (`false` is the expected staged state); and the row counts a backfill predicted. A migration that ran is not a migration that did what it said |

## Implementation guidelines

### Writing a migration

1. **Read the last two migrations.** Copy their shape: header comment explaining why, `create table if not exists`, explicit constraint names, `-- Rollback:` line.
2. **Number it from the target database's ledger, not from the repository.** Read `select version from crm.schema_migrations order by 1` on the database the migration will run against, then take the next free number. A branch that numbered itself `0030`–`0032` while `main` already carried `0030_validate_workspace_qualified_fks` produced two different `0030`s, one of them already applied in production; the branch was renumbered to `0031`–`0033`, never the database. Never reuse or reorder an applied number.
3. **Keep it additive.** New tables, new nullable columns, new indexes. A column that must be `not null` arrives nullable with a backfill, or with a safe default, and becomes `not null` in a later migration.
4. **Stage a constraint instead of blocking a table.** The repository's own pattern for a new foreign key on live data is migrations `0025`–`0030`: add it `NOT VALID`, prove the historical rows satisfy it with the read-only audit, then `validate constraint` in a later migration. Follow it. The reason is the lock: `ADD CONSTRAINT` without `NOT VALID` scans the table and blocks concurrent updates until it commits, while `VALIDATE CONSTRAINT` takes only `SHARE UPDATE EXCLUSIVE` (and `ROW SHARE` on the referenced table) because new rows are already being checked. `NOT VALID` is allowed for foreign key and check constraints only, and a constraint left unvalidated is a permanent blind spot: new writes are checked and old rows are not. [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html)
5. **Name every constraint and index** using the patterns in `database-schema-design`.
6. **Write the down file** and be honest in it. If the inverse is destructive, say so in the header the way `0000` does, and refuse to run when the table still holds rows.
7. **No data repair in a schema migration.** A backfill is its own migration, batched, idempotent and observable (see the strategy document's rules).
8. **State the conflict target and its mutable columns** for any table whose writer upserts. A migration that adds a natural key is also deciding which columns a later write may change, and the tenant column is never one of them.
9. **Never rewrite an applied migration.** A mistake gets a new migration that corrects it.

### Before you pick a number and a table name

The ledger on the target database settles the number, and the open branches settle the table. Both checks cost a minute and both failures are quiet.

- **Two branches can number themselves the same version.** On 2026-12-20 three open pull requests all carried a `0034`: the ideas domain, the workflow foundation and the workflow definitions, while `main` already had `0035`. Read `git ls-tree` on every open branch, not only on `main`, and take a number nobody else holds.
- **Two branches can create the same table with different columns.** The workflow foundation and the workflow definitions both created `crm.workflow_templates` and three siblings, with `template_key` vs `key` and `version_no` vs `version_number`. `create table if not exists` makes the second create a silent no-op, and the failure surfaces one statement later as a missing column on that branch's own index. A table name is a shared resource across branches the same way a version number is.
- **A renumbering that misses the header is not finished.** A file named `0034_workflow_definitions.sql` whose first line says `0035` tells the next reader two different things.

### Renumbering a branch

Renumbering is a rename plus a sweep, not a rewrite. When a number is already applied anywhere that matters, the branch moves:

1. Rename both files of each affected migration, keeping the pairing and the description.
2. Point each header comment at its own number; the header is the first thing the next reader trusts (`645a5ff`).
3. Update every statement that names a range or a specific version: `README.md`, `docs/README.md`, `docs/database/overview.md`, `docs/architecture/migration-compatibility-strategy.md`, `docs/database/schema-inventory.md` (generated), and code comments that cite a number.
4. Grep the repository for both the old numbers and the old range before pushing. A stale range in a document is how the next branch picks the wrong number again.
5. Re-run the replay and the dry run after the rename, because the runner orders by file name.

### Backfills

- Bounded batches with a checkpoint; safe to rerun; never overwrite a newer write.
- Reconcile after each batch: counts, null rates, key hashes, foreign-key integrity.
- Keep both shapes writable for the whole compatibility window; a backfill is not synchronisation.
- Remove the old shape in a separate approved migration after proving no writer remains.

### Deploy order: the data and the code that writes it

A migration that changes the *shape of the values* an application writes - not the schema - is only half a change. The deployed code keeps writing the old shape until it ships, and nothing fails while it does.

- **The migration and the code that understands it land together, or the code goes first.** Qualifying seed ids in the database while the deployed app still writes bare ones means a new workspace re-creates exactly the rows the migration just removed. It succeeds silently, because the old ids are free now, and the workspace is back in the broken state until the next run.
- **Say which side is live in the pull request.** "Migration applied, code not deployed" is a state someone has to hold in their head; write it in the description and in the apply report, with the window and what closes it.
- **Re-read the file on `main` after the merge and compare it with what ran.** The ledger records a name, not a hash: `md5sum db/migrations/<file>.sql` against the file you applied is the only check that the tree and production hold the same bytes. A rebase that edits an applied migration leaves them different and nothing complains.
- **A rewrite the down cannot reverse is a snapshot decision, made before the apply.** If the inverse cannot represent the result - two workspaces holding one constant id - the rollback is the branch taken before the run, and it has to exist before the first statement executes.

### Proving a data migration before anyone applies it

A migration that rewrites rows is not proved by reading it, and not by CI either: CI replays the chain on an empty database, so every statement matches zero rows and every statement succeeds. Prove it on a copy of production.

1. **Take a copy, not a guess.** A Neon branch of the production database is copy-on-write and instant: `POST /projects/{id}/branches` with the production branch as `parent_id`, an endpoint on it, then the connection string from `/connection_uri`. Delete the branch and the endpoint afterwards. This is the same mechanism the pre-migration snapshot uses.
2. **Run the up file, then measure.** Row counts per family before and after, and for every column that points at a rewritten id, a dangling count: `select count(*) from child c where c.col > '' and not exists (select 1 from parent p where p.id = c.col)`.
3. **Run it a second time.** Every statement should report zero rows. If one does not, the guard is not anchored and a later run will rewrite something it should not.
4. **Run the down file, then measure again.** A down file is code, and it is the one nobody runs until an incident.

Two traps this has already caught, both silent:

- **A child repointed to an id nothing created.** Inserting one qualified copy under the row's owner and then rewriting each child with its own `workspace_id` prefix leaves every other workspace pointing at an id that does not exist. Columns without a foreign key - most of `crm.companies`' `sector_id`, `country_id`, `source_id` and `governorate_id` - accept it without an error and the migration commits.
- **A greedy prefix strip.** `regexp_replace(id, '^.*_', '')` on `ws_abc_sec_hotels` yields `hotels`, not `sec_hotels`; `.*` runs to the last underscore. Use the capture form, `regexp_replace(id, '^.*_(sec_)', '\1')`, and run the down file to see it.

Put the dangle check inside the migration as a post-condition when the rewrite is subtle: a `do $$ ... $$` block that counts the children that no longer resolve and raises an exception with the count. A migration that fails is recoverable; one that commits broken references is a repair job discovered by a user.

### Changing a shape, not just adding one

A column that changes type, or a table that moves, is a different problem from an additive migration, and the policy document's expand-and-contract rule is the pattern: expand (both shapes writable), migrate (backfill and move writers), contract (remove the old shape in a separate approved migration). The three phases exist so that a code release can land in any of them without a coordinated deploy, which is the situation here: Vercel deploys the API and the client independently of the migration workflow. [Parallel change / expand and contract](https://martinfowler.com/bliki/ParallelChange.html)

### Applying to production

1. Review the exact pending list from the dry run — not "the migrations", the named versions.
2. Confirm a usable backup or a written forward-recovery plan. `docs/database/backup-restore.md` says the policy is not the proof; the restore is.
3. Run the manual workflow on `main`, mode `apply`, with the `APPLY` confirmation.
4. Verify the ledger and the object counts afterwards; the runner prints `crmTables`.
5. Record what ran and when in the change's report.

## Anti-patterns

- Editing `db/schema.sql` and expecting the schema to change.
- A `not null` column added to a table with rows, in one step.
- A foreign key added `NOT VALID` and never validated, so new rows are checked and old ones are not — and everyone forgets which.
- A down file that drops a table with data and says nothing.
- A backfill inside the same migration as the DDL, so a failure leaves both half-applied.
- Applying by hand to a database instead of through the workflow, so the ledger no longer describes the schema.
- Trusting a document that says the chain ends at `0024`.
- Numbering from the highest file in the branch while `main` moved on, so two migrations share a version and one of them is already applied in production.
- Renaming a migration and leaving its header comment, a README range or a code comment pointing at the old number.

## Security considerations

- `DATABASE_URL` reaches the workflow from an Actions secret. A connection string, a password or a token never appears in a migration file, a comment, a log line or a PR body.
- A migration can widen access without touching a single policy: a new `GRANT`, a dropped constraint, a relaxed check, a column that becomes readable by a role that could not read it before. A change like that is a security change and is reviewed as one.
- A backfill reads customer rows. Do not print them: the reconcile step reports counts, null rates, key hashes and foreign-key integrity, not sample records.
- The production apply is manual, `main` only, host pinned, and gated by the `APPLY` confirmation for a reason. Running it by hand against a database bypasses the ledger and leaves the schema undescribed.
- The dry run is the proof that a review step writes nothing. `scripts/verify-migrations-dry-run.mjs` runs in CI; a change that makes the dry run write is a defect, not a convenience.
- A down file that drops a table with rows is destructive by design. It refuses where silence would be worse (`0000` refuses while `crm.companies` has rows), and that refusal is a safety property to keep, not an obstacle to remove.

## Testing and validation

```bash
# a disposable server, never a database that matters
node scripts/apply-migrations.mjs --dry-run   # pending list, no writes
node scripts/apply-migrations.mjs             # apply the chain
node scripts/apply-migrations.mjs             # run again: must apply nothing
node scripts/audit-tenant-integrity.mjs       # read-only integrity, aggregate counts
```

The chain must rebuild from empty. `0000` is a `pg_dump` reconstruction that no-ops when `crm.companies` already exists, so a replay on an empty database is the only proof that a fresh environment can be created from the repository at all.

| Claim | Evidence |
| --- | --- |
| The chain is valid SQL | A full replay on a fresh disposable database |
| Nothing is pending | `--dry-run` output |
| The dry run is read-only | `scripts/verify-migrations-dry-run.mjs` (CI runs it) |
| The schema is what you think | The catalog: tables, columns, constraints, indexes for the objects you touched |
| Data still satisfies the constraint | `scripts/audit-tenant-integrity.mjs` before validating it |
| Rollback works | The down file run on a disposable database, and what it destroyed recorded |

**A check that reads migration SQL must strip its comments first.** A commented-out `create table` is not a table: the statement is disabled for the run and the ledger records nothing, so a checker that matches the raw file reports an object that does not exist. `scripts/check-skill-references.mjs` matched `create table` in the raw text until #351, and a skill naming a table that lived only in a `--` line passed the gate. It now removes block and line comments before matching. The rule holds for any tool that reads a migration to describe the schema: read what the server would run, not what the file contains.

## Definition of done

The migration is done when the chain replays from empty on a disposable database, the second run applies nothing, the dry run writes nothing, the integrity audit is clean or its findings are recorded, and every box below is true.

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

## External references

- `NOT VALID`, `VALIDATE CONSTRAINT` and the locks each takes: [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html)
- A composite foreign key needs a unique constraint on the referenced columns: [PostgreSQL 16, constraints](https://www.postgresql.org/docs/16/ddl-constraints.html)
- Expand and contract as three releaseable phases: [Parallel change](https://martinfowler.com/bliki/ParallelChange.html)
- Branching and restore on the host: [Neon branching](https://neon.com/docs/introduction/branching) — a branch is a copy-on-write clone that starts with its parent's data, which is why a branch is not a restore proof (see `database-operations`).

## Related skills

`neon-postgres`, `database-schema-design`, `database-testing`, `database-operations`, `tenant-boundaries`.
