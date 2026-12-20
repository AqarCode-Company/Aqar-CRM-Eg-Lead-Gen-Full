---
name: code-review
description: Review a focused diff for correctness, regressions, security, accessibility, data integrity, and verification gaps.
---
# Code Review
Understand expected behavior, read the full diff, and inspect callers, schema and tests. Report actionable bugs ordered by severity with location, impact, evidence and fix. Check authz, error paths, concurrency, retries, migrations, accessibility and compatibility when relevant. Do not report style preferences or infer vulnerabilities without tracing input and protections. Say what remains unverified; never claim checks ran without evidence.

## Database changes

For any diff that touches `db/migrations`, SQL in `api/_lib`, a constraint, an index, or a data-access path, add these six checks and route the detail rather than restating it:

- Schema from `db/migrations`, never from `db/schema.sql`; a new table has `workspace_id` and a documented owner (`database-schema-design`).
- Every new relationship is a composite workspace-qualified foreign key or an entry in `WRITE_RELATIONSHIPS` and `audit-tenant-integrity.mjs` (`tenant-boundaries`).
- The migration is additive or staged, has an accurate down file, and was replayed from empty (`database-migrations`).
- Values are bound, identifiers come from the allow-list, and the upsert cannot adopt a foreign row (`security-review`).
- Any new query has a named index or a plan, not a guess (`database-performance`).
- The database suites ran; a skipped suite is not a pass (`database-testing`).
