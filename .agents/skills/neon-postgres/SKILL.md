---
name: neon-postgres
description: Change Aqar CRM PostgreSQL queries, Neon connections, migrations, integrity, performance, backup, or restore behavior.
---
# PostgreSQL on Neon
Use the existing pg pool and DATABASE_URL. Do not create/link a Neon project for routine schema work or use production for tests. Inspect numbered migrations, schema docs and callers. Follow the up/down convention, deployed-version compatibility, rollback/forward recovery. Use disposable PostgreSQL 16 or configured isolated Neon branches. Parameterize values, use transactions and tenant-qualified relationships. Do not auto-repair historical customer data; use the read-only integrity audit first. Keep credentials out of source/logs/output.

For migration execution, make `--dry-run` strictly read-only, including when the migration ledger does not exist. Serialize runners with a transaction-scoped advisory lock and re-check each version after acquiring it so this works with Neon transaction poolers. Run production migrations only from the manual main-branch workflow with a rotated `DATABASE_URL` secret; review the exact pending list and verify a usable backup/forward-recovery plan before choosing apply. Never print or paste the connection string.
