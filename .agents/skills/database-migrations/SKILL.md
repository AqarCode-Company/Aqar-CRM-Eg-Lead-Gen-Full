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
| Current range | `0000`–`0030`, 31 up files, every one paired |
| Ordering | Lexical by file name. The runner sorts; there is no manifest |
| Runner | `scripts/apply-migrations.mjs` |
| Ledger | `crm.schema_migrations(version, applied_at, note)`; the ledger row commits in the same transaction as the migration |
| Concurrency | `pg_advisory_xact_lock(811194, 1)` then a version re-check, which is what makes concurrent runs safe behind a Neon transaction pooler |
| Dry run | `node scripts/apply-migrations.mjs --dry-run` lists pending migrations and writes nothing, including when the ledger does not exist. CI proves this on a fresh database |
| Down files | Never applied by the runner. Destructive. `0000_base_schema.down.sql` refuses while `crm.companies` has rows, then drops the whole `crm` schema |
| Snapshot | `db/schema.sql` (34 tables) is not the schema and is not applied by CI. Do not edit it expecting a schema change |
| Production | `.github/workflows/db-migrations.yml`: manual dispatch, `main` only, host pinned, `APPLY` confirmation, one concurrency group, `DATABASE_URL` from an Actions secret |

## Writing a migration

1. **Read the last two migrations.** Copy their shape: header comment explaining why, `create table if not exists`, explicit constraint names, `-- Rollback:` line.
2. **Number it** as the next four-digit value. Never reuse or reorder an applied number.
3. **Keep it additive.** New tables, new nullable columns, new indexes. A column that must be `not null` arrives nullable with a backfill, or with a safe default, and becomes `not null` in a later migration.
4. **Stage a constraint instead of blocking a table.** The repository's own pattern for a new foreign key on live data is migrations `0025`–`0030`: add it `NOT VALID`, prove the historical rows satisfy it with the read-only audit, then `validate constraint` in a later migration. Follow it.
5. **Name every constraint and index** using the patterns in `database-schema-design`.
6. **Write the down file** and be honest in it. If the inverse is destructive, say so in the header the way `0000` does, and refuse to run when the table still holds rows.
7. **No data repair in a schema migration.** A backfill is its own migration, batched, idempotent and observable (see the strategy document's rules).
8. **Never rewrite an applied migration.** A mistake gets a new migration that corrects it.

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
2. Confirm a usable backup or a written forward-recovery plan. `docs/backup-restore.md` says the policy is not the proof; the restore is.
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

## Related skills

`neon-postgres`, `database-schema-design`, `database-testing`, `database-operations`, `tenant-boundaries`.
