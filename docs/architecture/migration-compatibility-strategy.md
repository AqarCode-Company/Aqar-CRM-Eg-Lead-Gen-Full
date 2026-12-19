# Migration and Compatibility Strategy

## Current baseline

- Migration files `0000` through `0024` are present under `db/migrations/`.
- Every listed up migration has a paired `.down.sql` file.
- `package.json` exposes `db:migrate:dry`, `db:migrate`, and `db:apply`.
- CI starts PostgreSQL 16, applies migrations, then runs database integration suites.
- Migration 0000 documents a reconstructed production schema baseline and warns that its down migration drops the `crm` schema and all rows. Treat down migrations as potentially destructive.

## Required validation before adding product migrations

1. Run the complete chain against a brand-new disposable PostgreSQL 16 database.
2. Run against a representative existing schema snapshot with synthetic/scrubbed data.
3. Verify migration ledger behavior, ordering, checksums if supported, idempotency, and partially provisioned schema behavior.
4. Verify every FK, unique constraint, index, default, trigger, enum/check constraint, and cascade behavior.
5. Test rollback only in disposable databases; never run down migrations against production.
6. Capture before/after row counts and referential-integrity checks for any data transformation.
7. Verify workspace isolation and authorization with positive and negative integration tests.
8. Document forward-recovery if rollback is unsafe or lossy.

## Additive rollout pattern

- Prefer additive tables/columns and nullable/default-safe changes.
- Deploy code that can read old and new shapes before switching writes.
- Backfill in bounded batches with checkpoints, idempotency, and observability.
- Validate counts, null rates, FK integrity, and representative records.
- Switch reads/writes only after backfill verification.
- Retain compatibility for at least one release window where clients or jobs may lag.
- Remove legacy structures only in a separate approved migration after proving no callers or data dependencies remain.

## Workflow-specific safeguards

- Published WorkflowTemplateVersion records are immutable.
- WorkflowInstance stores an explicit template version reference.
- Per-instance overrides are separately persisted and audited.
- State transitions use a transaction and concurrency guard; duplicate requests must be idempotent.
- Do not auto-upgrade active instances when a template version is published.
- Workflow events must preserve actor, workspace, instance, transition, timestamp, and correlation/idempotency metadata.

## Data safety

Never expose secrets or client PII in migrations, fixtures, logs, or PR descriptions. Never use production data in a local test environment without approved anonymization. Any destructive operation requires an approved backup, dry-run, row-count reconciliation, referential-integrity validation, and rollback/forward-recovery plan.
