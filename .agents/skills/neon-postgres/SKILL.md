---
name: neon-postgres
description: Change Aqar CRM PostgreSQL queries, Neon connections, migrations, integrity, performance, backup, or restore behavior.
---
# PostgreSQL on Neon
Use the existing pg pool and DATABASE_URL. Do not create/link a Neon project for routine schema work or use production for tests. Inspect numbered migrations, schema docs and callers. Follow the up/down convention, deployed-version compatibility, rollback/forward recovery. Use disposable PostgreSQL 16 or configured isolated Neon branches. Parameterize values, use transactions and tenant-qualified relationships. Do not auto-repair historical customer data; use the read-only integrity audit first. Keep credentials out of source/logs/output.
