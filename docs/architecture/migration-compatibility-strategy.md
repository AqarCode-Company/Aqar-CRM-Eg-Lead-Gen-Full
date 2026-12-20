# Migration and Compatibility Strategy

## Current baseline

- `main` currently contains 36 up migrations through `0035`; draft PR #190 adds `0036_workflow_foundation.sql` with a paired down file. Recount both the target branch and open PRs when selecting a new number. The verified object counts are in `docs/database/discovery.md`; `docs/database/documentation-register.md` records which database document to trust for what.
- Every listed up migration has a paired `.down.sql` file, including migration `0036` in draft PR #190.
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
- Deploy code that can read both old and new shapes before switching reads.
- Keep both representations synchronized for the **entire compatibility window**, including while the backfill runs and after it completes. Every old-shape writer and every new-shape writer must update the canonical shape plus the compatibility shape until the cutover gate is explicitly approved; a backfill alone is not synchronization.
- If both shapes must accept writes during the compatibility window, use a single database transaction where both writes share a database, or a durable outbox/change-capture mechanism when they do not. Best-effort dual writes are not an acceptable consistency strategy.
- Backfill in bounded, idempotent batches with checkpoints, replay protection, and observability. The backfill must be safe to rerun while writes continue, and it must not overwrite a newer write from either shape.
- Reconcile old/new values after every backfill batch and run a protected final catch-up immediately before cutover; compare counts, null rates, hashes/business keys, FK integrity, and representative records.
- Switch reads only after reconciliation is clean, lagging clients/jobs are accounted for, and the dual-write/change-capture path has demonstrated zero unresolved lag. Keep the old-shape write path active until this cutover gate passes; disable it only in a later, separately reviewed release.
- Retain compatibility for at least one release window; define a rollback path that continues to write the old shape or replays the durable change log.
- Remove legacy structures only in a separate approved migration after proving no callers or data dependencies remain.

## Dual-write and cutover safeguards

- Define one canonical writer and the consistency mechanism before any old/new shape overlap.
- Prefer transactional dual-write only when both records share the same database transaction; otherwise use an outbox/change log with idempotent consumers and observable lag.
- Record reconciliation findings and block cutover on unresolved divergence.
- Do not remove the old shape until all old writers, scheduled jobs, webhooks, imports, reports, and external clients are proven inactive.

## Workflow-specific safeguards

- Published WorkflowTemplateVersion records are immutable.
- WorkflowInstance stores an explicit template version reference.
- Per-instance overrides are separately persisted and audited.
- State transitions use a transaction and concurrency guard; duplicate requests must be idempotent.
- Do not auto-upgrade active instances when a template version is published.
- Workflow events must preserve actor, workspace, instance, transition, timestamp, and correlation/idempotency metadata.

## Data safety

Never expose secrets or client PII in migrations, fixtures, logs, or PR descriptions. Never use production data in a local test environment without approved anonymization. Any destructive operation requires an approved backup, dry-run, row-count reconciliation, referential-integrity validation, and rollback/forward-recovery plan.
