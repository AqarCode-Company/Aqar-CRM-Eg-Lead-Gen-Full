# Database Engineering Skills Programme: Progress Report

- **Owner:** the agent working the database skills programme for `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`.
- **Purpose:** a durable record so any later session can continue without repeating a phase. Every entry states what was inspected, what was found, what changed, what was executed, and what is next.
- **Rule:** implemented is not verified. A phase is VERIFIED only when the evidence column names a command that was run and its result.

## Phase checklist

| Phase | Deliverable | Status | Acceptance criterion |
| --- | --- | --- | --- |
| 0 | Discovery: technology profile, file inventory, skills inventory, documentation register, initial capability matrix | **VERIFIED** | Profile proved from source and by replaying the migration chain; every database document classified; no destructive change |
| 1 | Verified architecture map, skill coverage matrix, missing-skill register, conflicting-guidance register, prioritised plan | **VERIFIED** | Every capability area has a verdict backed by a file, and every proposed skill has a named gap |
| 2 | Primary skill and specialist skills, repository-specific references, routing matrix, skill validation report | **VERIFIED** | Each skill has purpose, use/don't-use, discovery steps, workflow, safety, validation, review checklist, failure modes, deliverables, references |
| 3 | Mandatory database routing in the agent instruction system, discovery verification, routing scenarios, missing-skill fallback | **VERIFIED** | `AGENTS.md` routes database work to the primary skill; the route is testable by the repository's own mechanism |
| 4 | Canonical database documentation set, before/after mapping, updated cross-references, cleanup report | **VERIFIED** | One canonical source per question; every stale count corrected; `check-docs` still clean |
| 5 | Validation against real schema, migrations, tenant boundaries, SQL and PostgreSQL testing workflows | **PARTIAL** | Replay, audit and the tenant suite run on a disposable database, with output recorded |
| 6 | Final acceptance and independent review | **VERIFIED** | The review checklist in the mission is answered item by item with evidence |

## Phase 0 — VERIFIED

### Inspected

- The whole repository at `main` = `f2ceb19` (929 commits of history present).
- `db/**` (31 up migrations, 31 down files, `db/schema.sql`), `api/**` (123 files in `api/_lib`, 29 of them holding SQL, 124 DB actions), `scripts/**` (21 operational scripts), `.github/workflows/**` (7 workflows), `tests/**`, `e2e/**`, `ops/**`, `package.json`, `.env.example`, `AGENTS.md`, `README.md`, all 122 Markdown files, all 21 skills in `.agents/skills/`.

### Found

1. The stack is PostgreSQL on Neon through `pg`, Express 5 plus Vercel adapters, a custom migration runner with a ledger and an advisory lock, and Firebase Auth identity where the UID **is** the workspace id. No ORM, no abstraction layer, no Firestore at runtime.
2. `db/schema.sql` is a 34-table partial snapshot; the migration chain is authoritative and produces 79 tables + 1 view, 974 columns, 213 indexes, 138 foreign keys, 21 of them workspace-qualified composites, 24 unique and 79 check constraints, no triggers and no stored functions.
3. Tenant isolation is a write-path invariant in `api/_lib/db.ts`: allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation inside the caller's workspace, lifecycle-aware delete, audit rows, demo read-only.
4. `neon-postgres` is the existing database skill: correct in its invariants, ~15 lines, no workflow, no routing, no review checklist. Eight capability areas are PARTIAL and performance is MISSING.
5. The documentation is strong where it is current (`docs/security/*`, `docs/database/backup-restore.md`, `docs/architecture/migration-compatibility-strategy.md`) and stale in its counts: three files still say the chain ends at `0024`, one says 78 tables, one inventory stops at `0027`. No document is a duplicate of another and none is safe to delete.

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

## Phase 1 — VERIFIED

Delivered `architecture-map.md` (layers, action surface, table ownership measured from the code, migration and test topology, operational surfaces, where each answer lives, and an explicit list of what the architecture does not have) and `skill-plan.md` (the decision: one primary, five specialists, five extended skills, six suggested capabilities rejected with reasons, the routing matrix, and a prioritised plan).

The measured table-ownership map changed one judgement: `companies`, `workspaces`, `social_accounts`, `channel_accounts` and `assistant_settings` are named by many modules, so a change to one of them is a cross-module change and the plan says so.

### Correction issued in Phase 1

The Phase 0 documents said 138 foreign keys "of which 87 are workspace-qualified composites". That was wrong: 87 counts every foreign key whose first column is `workspace_id`, including the plain tenant key. The real breakdown is 21 composite workspace-qualified keys, 66 tenant-only keys and 51 plain `id` references. `discovery.md`, `skills-coverage.md`, `documentation-register.md` and this report were corrected in four commits.

## Phase 2 — IMPLEMENTED

| Skill | State | Evidence |
| --- | --- | --- |
| `neon-postgres` (primary) | Rewritten in both languages: routing matrix, nine invariants, migration safety, validation table, ten-item review checklist, failure modes, canonical reference table | `.agents/skills/neon-postgres/SKILL.md` |
| `database-schema-design` | Created: verified conventions table, object-naming table, the six-question new-table gate, validation, checklist | `.agents/skills/database-schema-design/SKILL.md` |
| `database-migrations` | Created: the runner's guarantees, authoring rules, the replay loop, backfills, production apply, checklist | `.agents/skills/database-migrations/SKILL.md` |
| `database-performance` | Created: pool and index constraints, the seven hot paths, how to measure, index rules, pagination, checklist | `.agents/skills/database-performance/SKILL.md` |
| `database-testing` | Created: disposable database routes, the suites that exist, the anti-skip gate, writing a test, checklist | `.agents/skills/database-testing/SKILL.md` |
| `database-operations` | Created: the restore proof, backup honesty table, pool and connection behaviour, monitoring, classification, incident steps | `.agents/skills/database-operations/SKILL.md` |
| Five existing skills | `tenant-boundaries`, `security-review`, `code-review`, `testing-quality`, `backend-api` each gained one section that points at the specialists | each `SKILL.md` and `SKILL.ar.md` |

Every skill was written in English and Arabic in the same change, and every committed file was verified by re-fetching it from GitHub and matching its character count to the local copy.

**Not yet done in Phase 2:** the skill validation report (each skill read end to end as a fresh agent would, checking that its citations resolve and its commands exist). That is the first task of the next run, before Phase 4.

## Phase 3 — IN PROGRESS

- `AGENTS.md` now carries a mandatory routing section: the definition of a database task, the specialist to load for each, the canonical references that must be read first, the evidence required, the missing-skill fallback, how conflicts are resolved, and the destructive operations that need approval.
- `docs/agents/skills-catalog.md` lists all 26 skills and states that every database task starts at `neon-postgres`.
- `docs/agents/skill-improvements.md` records the change with its evidence.
- **Not yet done:** proving discoverability through the repository's own mechanism, and writing the routing scenarios (a task in, the expected skill set out). The repository has no automated skill-discovery check, so this has to be a written scenario set with a manual walk-through, and the report must not claim automatic loading.

## Repository fix delivered alongside Phase 2

`scripts/check-schema.mjs` hard-coded `/home/sandbox/aqar/src/types/crm.ts` and `/home/sandbox/.neon/dburl`, so it could not run anywhere else. It now resolves the types file relative to itself, reads `DATABASE_URL` like every other database script, applies the same SSL rule, and exits non-zero when an interface has a field with no column. It also had a real bug: it mapped `ownerId` to `owner_id`, while the data layer maps `ownerId` to `workspace_id` on every table except `workspaces`. With that fixed it runs clean against a replayed database and reports "Every field the app models has a column" for all 18 mapped interfaces. It is exposed as `npm run check:db-schema` / `bun run check:db-schema`. It is not wired into CI: that changes what a pull request must pass, which is a decision for the user.

## Phases 2 to 6 — second run

| Phase | Delivered | Evidence |
| --- | --- | --- |
| 2 validation | `skill-validation.md`: citation check (66 paths, 14 commands), index check, schema-claim check, and the three things the read-through corrected | `node scripts/generate-skills-index.mjs --check` prints `Skills index is current.` |
| 3 | `AGENTS.md` mandatory routing (previous run), `skill-validation.md` §3 with ten routing scenarios and §4 stating exactly what discoverability is and is not proven | catalog gate green; 26 skills on disk and 26 in the catalog |
| 4 | `schema-inventory.md` generated from a replay; the object inventory marked historical; the integrity map given a scope note with its findings preserved; the three stale ranges corrected | `check-docs` clean apart from a pre-existing empty `CONTRIBUTING.md` |
| 5 | The migration chain, the integrity audit and every database suite ran on PostgreSQL 16 in the repository's own CI, on a tree that contains all the skills | CI run 50612724794 on `f0e2baf`: success (postgres:16-alpine, migrations, tenant audit, tenant-boundary suite, full vitest, `assert-db-suites`, build) |
| 6 | `independent-review.md`: the mission's fourteen review questions answered, eight findings with disposition, and the limits stated | the review document |

### Phase 5, stated precisely

Two different things were checked, and they should not be confused:

- **Locally**, the chain was replayed on a disposable PostgreSQL server from the `embedded-postgres` package. That package publishes 17, 18 and 19 only, so the local server was **not** version 16. It proves the SQL is valid and the catalog claims are real; it does not prove 16-specific planner behaviour.
- **In CI**, `.github/workflows/ci.yml` runs the same chain on a `postgres:16-alpine` service and then the tenant-integrity audit, the isolated tenant-boundary suite, the full Vitest run and `assert-db-suites`. That job succeeded on `f0e2baf`, a commit whose tree contains every database skill. This is the PostgreSQL 16 evidence, and it comes from CI rather than from a server in this environment.

Not run anywhere: `scripts/backup-restore-drill.mjs`, which needs a second PostgreSQL server. `database-operations` says the drill is the only restore proof, so no restore claim is made.

## Remaining work, for whoever continues

1. R7 in `independent-review.md`: the relationship inventory lives in three places. Consolidating it is a code change with its own tests.
2. R4: nothing enforces skill loading. A marker in a PR template would be theatre; a real mechanism does not exist in this repository.
3. `CONTRIBUTING.md` was empty and failed `check-docs` when this report was written. It is written
   now, and `check-docs` passes.
4. The backup/restore drill has not been executed here.
5. The push path: the parent said the shell can push with the vault token, but the sandbox has no credential and the vault never returns a secret value, so commits still go through the GitHub web UI.
