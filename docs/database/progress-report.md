# Database Engineering Skills Programme: Progress Report

- **Owner:** the agent working the database skills programme for `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`.
- **Purpose:** a durable record so any later session can continue without repeating a phase. Every entry states what was inspected, what was found, what changed, what was executed, and what is next.
- **Rule:** implemented is not verified. A phase is VERIFIED only when the evidence column names a command that was run and its result.

## Phase checklist

| Phase | Deliverable | Status | Acceptance criterion |
| --- | --- | --- | --- |
| 0 | Discovery: technology profile, file inventory, skills inventory, documentation register, initial capability matrix | **VERIFIED** | Profile proved from source and by replaying the migration chain; every database document classified; no destructive change |
| 1 | Verified architecture map, skill coverage matrix, missing-skill register, conflicting-guidance register, prioritised plan | IN PROGRESS | Every capability area has a verdict backed by a file, and every proposed skill has a named gap |
| 2 | Primary skill and specialist skills, repository-specific references, routing matrix, skill validation report | NOT STARTED | Each skill has purpose, use/don't-use, discovery steps, workflow, safety, validation, review checklist, failure modes, deliverables, references |
| 3 | Mandatory database routing in the agent instruction system, discovery verification, routing scenarios, missing-skill fallback | NOT STARTED | `AGENTS.md` routes database work to the primary skill; the route is testable by the repository's own mechanism |
| 4 | Canonical database documentation set, before/after mapping, updated cross-references, cleanup report | NOT STARTED | One canonical source per question; every stale count corrected; `check-docs` still clean |
| 5 | Validation against real schema, migrations, tenant boundaries, SQL and PostgreSQL testing workflows | NOT STARTED | Replay, audit and the tenant suite run on a disposable database, with output recorded |
| 6 | Final acceptance and independent review | NOT STARTED | The review checklist in the mission is answered item by item with evidence |

## Phase 0 — VERIFIED

### Inspected

- The whole repository at `main` = `f2ceb19` (929 commits of history present).
- `db/**` (31 up migrations, 31 down files, `db/schema.sql`), `api/**` (123 files in `api/_lib`, 29 of them holding SQL, 124 DB actions), `scripts/**` (21 operational scripts), `.github/workflows/**` (7 workflows), `tests/**`, `e2e/**`, `ops/**`, `package.json`, `.env.example`, `AGENTS.md`, `README.md`, all 122 Markdown files, all 21 skills in `.agents/skills/`.

### Found

1. The stack is PostgreSQL on Neon through `pg`, Express 5 plus Vercel adapters, a custom migration runner with a ledger and an advisory lock, and Firebase Auth identity where the UID **is** the workspace id. No ORM, no abstraction layer, no Firestore at runtime.
2. `db/schema.sql` is a 34-table partial snapshot; the migration chain is authoritative and produces 79 tables + 1 view, 974 columns, 213 indexes, 138 foreign keys, 21 of them workspace-qualified composites, 24 unique and 79 check constraints, no triggers and no stored functions.
3. Tenant isolation is a write-path invariant in `api/_lib/db.ts`: allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation inside the caller's workspace, lifecycle-aware delete, audit rows, demo read-only.
4. `neon-postgres` is the existing database skill: correct in its invariants, ~15 lines, no workflow, no routing, no review checklist. Eight capability areas are PARTIAL and performance is MISSING.
5. The documentation is strong where it is current (`docs/security/*`, `docs/backup-restore.md`, `docs/architecture/migration-compatibility-strategy.md`) and stale in its counts: three files still say the chain ends at `0024`, one says 78 tables, one inventory stops at `0027`. No document is a duplicate of another and none is safe to delete.

### Changed

Four Phase 0 documents added under `docs/database/`:

- `discovery.md` — verified technology profile, live schema facts, data-access patterns, full file inventory, executed evidence.
- `skills-coverage.md` — skill inventory, capability matrix A–J with verdicts, missing-skill register, conflicting-guidance register.
- `documentation-register.md` — every database-relevant document classified with verification, action and removal risk.
- `progress-report.md` — this file.

No existing file was edited, moved or deleted. No migration, script, workflow or application code was touched.

### Executed evidence

On a disposable PostgreSQL server started from the `embedded-postgres` npm package at `127.0.0.1:55432` (the mechanism `scripts/rig-up.sh` uses), with no hosted database contacted:

| Command | Result |
| --- | --- |
| `node scripts/apply-migrations.mjs` | 31 migrations applied, `crmTables: 80` |
| same, second run | `applied: []` — idempotent |
| `node scripts/apply-migrations.mjs --dry-run` | `wouldApply: []`, no writes |
| `node scripts/apply-schema.mjs` on a fresh database | `crmTables: 34`, `crmIndexes: 90` |
| `node scripts/audit-tenant-integrity.mjs` | 138 FKs, 21 application relationships, 6 consistency rules, 3 domain rules, 0 findings, read-only |
| `node scripts/check-docs.mjs` | `docs: clean (122 markdown files checked)` |

### Remaining risks at the end of Phase 0

1. The local replay ran on PostgreSQL 19, not the 16 that CI and production use. Schema validity is proven; version-specific planner behaviour is not.
2. The vitest suites, the tenant-boundary suite and the backup/restore drill were not executed locally. They need the full dependency tree and, for the drill, a second server. Phase 5 must run them or record why not.
3. `scripts/check-schema.mjs` hard-codes `/home/sandbox/...` paths, so the type-to-column check cannot run in CI. It is a tooling defect, not a documentation one, and it is out of scope for a skills change; it is recorded here so it is not lost.
4. The programme runs against a live repository that other work is also changing. Baselines are pinned by commit in each document.

### Next

Phase 1: turn the coverage matrix into a verified architecture map and a final skill decision — which existing skill becomes the primary router, which specialists are genuinely missing, and which proposed skills are rejected as duplicates of `tenant-boundaries`, `security-review` or `testing-quality`.
