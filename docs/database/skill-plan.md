# Database Skills: Coverage Decisions and Improvement Plan

- **Status:** Phase 1 deliverable, verified against `main` at `f2ceb19`. This document turns the Phase 0 registers into decisions.
- **Rule applied:** a new skill is created only where a capability has no owner and cannot be added to an existing skill without turning that skill into two skills. Everything else is an edit.

## 1. Decision

| | Skill | Action | Why |
| --- | --- | --- | --- |
| **Primary** | `neon-postgres` | **Rewrite as the entry point** | Already the routed database skill in `AGENTS.md`, already in the catalog, already bilingual, and its invariants match the code. It has no routing, no workflow, no review checklist and no coverage of performance, testing, recovery or design. Keep the name: `AGENTS.md`, `docs/agents/skills-catalog.md` and `.github/labeler.yml` all point at it. |
| Specialist | `database-schema-design` | **Create** | Capability A and the schema half of B have no owner. `domain-modeling` decides whether an entity should exist; nothing states how a table is written here (text ids, `workspace_id`, `is_deleted`, `updated_at`, composite unique `(workspace_id, id)`, the new-table gate). |
| Specialist | `database-migrations` | **Create** | Capability C has policy in `docs/architecture/migration-compatibility-strategy.md` but no procedure, and `neon-postgres` states rules without steps. Authoring, replay, backfill, `NOT VALID` then validate, production apply. |
| Specialist | `database-performance` | **Create** | Capability D is the one area with no guidance at all. The repository has real hot paths, 11 indexes on `companies`, a pool of 4 and OFFSET paging; none of it is written down. |
| Specialist | `database-testing` | **Create** | Capability G has a toolchain skill (`testing-quality`) but no database loop: disposable database, replay, negative tenant cases, and proving a suite ran rather than skipped. |
| Specialist | `database-operations` | **Create** | Capability H is split today between `docs/database/backup-restore.md`, `docs/engineering/observability.md` and `devops-vercel`, which is delivery-side. No skill covers pool exhaustion, connection failure, restore validation, or what to do during an incident. |
| Extend | `tenant-boundaries` | **Edit** | Capability E is already strong. Add the composite-FK migration pattern (`0025`–`0030`), the audit tool and the `WRITE_RELATIONSHIPS` inventory so the skill stops describing the rule without the mechanism. |
| Extend | `security-review` | **Edit** | Capability F is application security today. Add the database-specific parts: one credential with full rights, no RLS, secret handling for `DATABASE_URL` and `ASSISTANT_ENCRYPTION_KEY`, PII in `companies`/`contacts`, and the deletion path. |
| Extend | `code-review` | **Edit** | Capability J has no database checklist. Add a short, mandatory database section that routes to the specialists instead of restating them. |
| Extend | `testing-quality` | **Edit** | Add one line pointing database work at `database-testing`, and the `assert-db-suites` rule. |
| Extend | `backend-api` | **Edit** | Add one line: SQL belongs in `api/_lib`, the generic path is the constrained path, and a specialized handler must not re-implement it. |
| Reject | `database-architecture` | **Reject** | Duplicates `domain-modeling` (ownership, lifecycle, boundaries) plus the new `database-schema-design`. Creating it would give an agent two places to look for the same decision. |
| Reject | `postgresql-engineering` | **Reject as a separate skill** | The PostgreSQL specifics that matter here are schema mechanics (types, ids, JSONB, constraints) and plan reading. They belong in `database-schema-design` and `database-performance`; a third skill repeating them is the "one giant skill" problem in three parts. |
| Reject | `database-security` | **Reject** | Duplicates `security-review` + `tenant-boundaries`, both of which are stronger and evidence-backed. Extend them instead. |
| Reject | `database-multi-tenancy` | **Reject** | `tenant-boundaries` **is** this skill. Renaming it would break every reference and gain nothing. |
| Reject | `database-integrity` | **Reject** | The integrity rules live in `tenant-boundaries` (enforcement) and `docs/security/generic-write-relationship-integrity.md` (the inventory). A skill that restates them would drift from both. |
| Reject | `database-review` | **Reject** | `code-review` and `security-review` are the review gates. A database review checklist belongs inside `code-review`, not in a rival review skill. |
| Reject | `database-documentation` | **Reject** | Documentation practice is `skill-maintenance` plus `docs/database/documentation-register.md`. A skill for it would be a third place to record the same rules. |

**Result:** one primary skill rewritten, five specialists created, five existing skills extended, six suggested capabilities rejected with reasons. Final database surface: 6 skills, not 12.

## 2. What each skill owns, and what it must not do

| Skill | Owns | Must not |
| --- | --- | --- |
| `neon-postgres` (primary) | Entry point: the routing matrix, the mandatory discovery sequence, the invariant list, the review gate, and the list of canonical references | Restate the specialists' procedures. It routes and it gates. |
| `database-schema-design` | New tables, columns, constraints, ids, JSONB, denormalisation, naming, the new-table gate, the ownership declaration | Decide whether an entity should exist (that is `domain-modeling`) |
| `database-migrations` | Authoring a migration, ordering, replay, `NOT VALID` then validate, backfills, down files, production apply, drift | Design the schema (that is `database-schema-design`) |
| `database-performance` | Plans, index justification, the known hot paths, pagination, pool sizing, what to measure | Add indexes without a query that needs them |
| `database-testing` | Disposable database, replay, integration and tenant suites, negative cases, proving suites ran | Restate the whole Vitest toolchain (that is `testing-quality`) |
| `database-operations` | Backup and restore proof, connection failure, pool exhaustion, monitoring signals, incident steps, retention and classification | Own the deployment pipeline (that is `devops-vercel`) |

## 3. Routing matrix (draft, becomes the primary skill's core)

| Task | Load |
| --- | --- |
| Add or change a table, column, constraint or index | `neon-postgres` → `database-schema-design` → `database-migrations` |
| Write or change SQL in a handler | `neon-postgres` → `backend-api` → `database-performance` if it is a read path |
| Add a migration | `neon-postgres` → `database-migrations` → `database-testing` |
| Workspace isolation, cross-tenant risk, ownership fields, upserts | `neon-postgres` → `tenant-boundaries` (+ `security-review` for an exploitable path) |
| Slow screen, big table, pagination, missing index | `neon-postgres` → `database-performance` |
| Database tests, fixtures, a suite that skipped | `neon-postgres` → `database-testing` |
| Backup, restore, connection errors, pool exhaustion, incident | `neon-postgres` → `database-operations` |
| Review a database diff | `neon-postgres` → `code-review` (+ `security-review`, `tenant-boundaries`) |
| New product entity | `domain-modeling` → `database-schema-design` → `database-migrations` |
| Data cleanup, retention, PII, deletion request | `neon-postgres` → `database-operations` (+ `security-review`) |

## 4. Edits to existing skills, with the evidence that justifies each

| Skill | Edit | Evidence |
| --- | --- | --- |
| `tenant-boundaries` | Add: composite workspace-qualified FK pattern; `audit-tenant-integrity.mjs` as the read-only first step; `WRITE_RELATIONSHIPS` as the generic-write inventory; the two places the inventory is duplicated and must both be updated | `db/migrations/0025`–`0030`; `scripts/audit-tenant-integrity.mjs`; `api/_lib/db.ts` |
| `security-review` | Add: single full-rights `DATABASE_URL`, no RLS, no per-tenant role; secrets `DATABASE_URL` and `ASSISTANT_ENCRYPTION_KEY`; PII in `companies`/`contacts`; deletion path and audit | `.env.example`; `api/_lib/secretBox.ts`; `docs/security/overview.md` |
| `code-review` | Add a database checklist of six lines that routes to the specialists | Phase 0 capability J verdict |
| `testing-quality` | Add: database work → `database-testing`; a skipped suite is not a pass (`assert-db-suites.mjs`) | `scripts/assert-db-suites.mjs`; `.github/workflows/ci.yml` |
| `backend-api` | Add: SQL lives in `api/_lib`; generic path is the constrained path; specialized handlers must not re-implement it | `api/_lib/db.ts`; `docs/security/action-level-authorization-matrix.md` |

## 5. Prioritised plan

| Order | Work | Acceptance criterion |
| --- | --- | --- |
| 1 | Rewrite `neon-postgres` as the primary router (English + Arabic) | An agent reading only this skill can route any of the ten database task types to the right specialist and the right canonical document |
| 2 | `database-schema-design` (English + Arabic) | Contains the verified table conventions, the new-table gate and the ownership declaration, each citing a migration or a handler |
| 3 | `database-migrations` (English + Arabic) | Contains the author → replay → validate → apply procedure with the real commands and the real workflow name |
| 4 | `database-testing` (English + Arabic) | Contains the disposable-database loop and the "a skip is not a pass" rule, with the commands that exist today |
| 5 | `database-performance` (English + Arabic) | Names the hot paths, how to get a plan, and the index rules; no invented metrics |
| 6 | `database-operations` (English + Arabic) | Contains the restore proof, the pool and connection failure behaviour, the metrics to read and the incident steps |
| 7 | Extend the five existing skills | Each edit is one paragraph or less and points at a specialist rather than duplicating it |
| 8 | Update `docs/agents/skills-catalog.md` and `docs/agents/skill-improvements.md` | The catalog lists 26 skills; the log records the change with evidence |
| 9 | Phase 3: `AGENTS.md` mandatory routing | `AGENTS.md` names the primary skill and the trigger list from the mission, and states the fallback when a skill is missing |

## 6. Risks in this plan

| Risk | Mitigation |
| --- | --- |
| Six skills drift into overlap | Each skill's "must not" row in §2 is written into the skill itself as a boundary line |
| Arabic companions fall behind | Every skill is written in English and Arabic in the same change, as `skill-maintenance` requires |
| Skills restate documents that then change | Skills cite documents and files; they do not copy their content. The primary skill holds the reference list |
| The routing matrix rots as the code changes | `AGENTS.md` and the catalog are updated in the same change; `skill-maintenance` requires reconciling after a verified change |
| A specialist is created for a gap that does not exist | Every creation above maps to a Phase 0 verdict of PARTIAL or MISSING with a named missing capability |

## 7. What Phase 2 will not do

- It will not add a skill for SQL Server, an ORM, Prisma, Drizzle, Supabase or EF Core. The repository has none of them (`package.json`; `api/_lib`).
- It will not install an external skill. The catalog's curated sources are adapted, not copied, and nothing here needs a new upstream.
- It will not restate the mission's twelve capability names as twelve skills.
- It will not claim that an agent automatically loads a skill. Discovery is by convention (`AGENTS.md` + catalog); Phase 3 makes the route mandatory and states the fallback.
