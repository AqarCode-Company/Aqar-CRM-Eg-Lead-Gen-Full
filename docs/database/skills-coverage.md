# Database Skills: Existing Inventory and Capability Matrix

- **Status:** Phase 0 deliverable, verified against `main` at `f2ceb19`.
- **Question this answers:** what database engineering guidance already exists, how good is it, and where are the gaps that Phase 2 has to close.

## 1. How skills are discovered in this repository

| Mechanism | Fact |
| --- | --- |
| Skill location | `.agents/skills/<name>/SKILL.md`, one directory per skill, 21 skills |
| Format | YAML frontmatter with `name` and `description`, then a Markdown body. Some carry `metadata.source` (only `git-workflow` does). |
| Language | Every skill has an English `SKILL.md` (canonical entry point) and an Arabic `SKILL.ar.md` companion that must stay in sync |
| Router | `AGENTS.md` §"Agent skills" classifies work and names the skills; `docs/agents/skills-catalog.md` is the index (21 rows, matching the 21 directories) |
| Instruction files | `AGENTS.md` is the only agent instruction file in the repository. There is no `CLAUDE.md`, no `opencode.json`/`.opencode`, no `.cursor`/`.windsurf` configuration and no plugin manifest. |
| Enforcement | Convention only. `AGENTS.md` says an agent MUST read every materially matching skill, and states plainly that discovery varies by coding agent and the routing section is the fallback. Nothing verifies that a skill was loaded. |
| Adaptation loop | `skill-maintenance` skill + `docs/agents/skill-improvements.md` log with dated evidence |

## 2. Existing skills that touch the database

| Skill | Database-relevant content | Depth | Verdict |
| --- | --- | --- | --- |
| `neon-postgres` | The database skill. pg pool and `DATABASE_URL`, no Neon project per task, numbered migrations with up/down, deployed-version compatibility, rollback/forward recovery, disposable PG16 or isolated Neon branch, parameterised values, transactions, tenant-qualified relationships, no auto-repair of historical data, read-only integrity audit first, credentials out of source/logs, dry-run read-only, advisory lock and re-check, production migration only through the manual workflow | ~15 lines, dense but thin | **Improve, do not replace.** It is the right entry point and names the right invariants, but it has no workflow, no review checklist, no failure modes, no routing to specialists, and no coverage of performance, testing, backup/restore or schema design. |
| `tenant-boundaries` | Trace identity → workspace → lookups → joins → writes → imports → callbacks → jobs → deletes; isolation is a server/database invariant; ownership immutable on update; `ON CONFLICT` must not reassign tenancy; child rows scoped by parent **and** workspace; legacy cross-workspace children must be tested; no repair before the integrity audit | 3 paragraphs | **Strong. Reuse as the multi-tenancy authority.** Missing: the composite-FK inventory and the specific migration pattern (`0025`–`0030`). |
| `backend-api` | Express/Vercel adapters → shared `api/_lib/` → PostgreSQL; verified identity; Zod; parameterised SQL; allow-listed identifiers; rate limits; audit events; idempotency; atomic claim before provider I/O | 3 paragraphs | **Strong for the API layer.** It is the natural home for "where SQL is allowed to live". |
| `domain-modeling` | Terms, ownership, lifecycle, invariants before new tables; Company canonical; Opportunity vs pipeline; Evidence Source owns provenance; no new product tables before Phase 0 boundaries and migration strategy review | Substantial | **Strong for schema design decisions.** |
| `security-review` | Injection, authz vs authn, IDOR, nested records and upserts, atomic claims, secret handling, tenant isolation | Substantial | **Strong.** Database security is covered as application security; it does not cover credentials, least privilege or PII classification in the database itself. |
| `testing-quality` | Bun/Vitest/PostgreSQL integration commands, isolated databases, synthetic data, negative tenant cases, `assert-db-suites` intent, "never use production credentials or data" | Substantial | **Strong.** Missing: how to stand up a disposable database, migration replay testing, and what "the database suites actually ran" means mechanically. |
| `code-review` | Correctness, regressions, security, data integrity, migrations, verification gaps | Short | **Adequate as a gate**, but it has no database-specific review checklist (schema, SQL, migration, index, backward compatibility). |
| `devops-vercel` | CI workflows, secrets, backup/recovery, observability, scheduled jobs | Long, repository-wide | **Covers the operations surface** but from the delivery side: it does not state database recovery objectives, restore validation or capacity practice. |
| `ai-assistant-engineering` | Assistant persistence, provider keys encrypted at rest, tool scoping | Moderate | Adjacent, not a database skill. |
| `research`, `grilling`, `wayfinder`, `prototype`, `issue-delivery`, `git-workflow`, `skill-maintenance` | Process skills | n/a | Out of database scope, but `research` and `skill-maintenance` govern how this programme must justify its changes. |
| Frontend skills (`frontend-design`, `react-best-practices`, `web-design-guidelines`, `arabic-ux-content`, `frontend-product-flow-architect`) | Not database | n/a | Out of scope |

## 3. Capability matrix

Verdicts: **COVERED** (a skill states it and the repository proves it), **PARTIAL** (mentioned but not actionable, or actionable but unproven), **MISSING** (nothing states it).

| Area | Coverage today | Verdict | Gap |
| --- | --- | --- | --- |
| **A. Architecture & design** — modelling, normalization, bounded contexts, ownership, schema evolution, naming, lifecycle | `domain-modeling`, `docs/architecture/domain-ownership-matrix.md`, `docs/database/relational-ownership-and-integrity-map.md`, `docs/architecture/target-state-logical-erd.md` | PARTIAL | No naming-convention statement (the repo uses `crm.` + snake_case columns + text ids + `workspace_id`); no normalisation/denormalisation policy (`company_name` is denormalised on `activities`); no data-lifecycle design guidance |
| **B. PostgreSQL engineering** — types, UUIDs, JSONB, constraints, composite FKs, partial/expression indexes, CTEs, window functions, transactions, isolation, locking, deadlocks, catalog inspection | Implicit in migrations and `db.ts`; `neon-postgres` mentions transactions and tenant-qualified relationships | PARTIAL | No skill explains *this repo's* id strategy (text ids kept from Firestore), its JSONB usage (`audit_logs.previous_values`, proposal payloads), its `FOR SHARE`/`FOR UPDATE` locking choices, or how to inspect the catalog |
| **C. Migration engineering** — ordering, additive/expand-contract, rollback, forward recovery, backfills, lock-aware DDL, replay, drift | `neon-postgres` (thin), `docs/architecture/migration-compatibility-strategy.md` (strong, but written as a plan), `scripts/apply-migrations.mjs` | PARTIAL | The strategy document is not referenced from any skill; no statement of the `0000`–`0030` conventions (four-digit prefix, paired down file, idempotent base, `NOT VALID` then validate); no drift-detection procedure beyond `check-schema.mjs`, which is broken outside one machine |
| **D. Performance** — EXPLAIN, plans, index selection, N+1, pagination, pool tuning, slow queries | `docs/database/overview.md` (one line), `db.ts` keyset pagination, `docs/engineering/observability.md` metrics | MISSING as guidance | No skill teaches how to read a plan here, which query paths matter (dashboard, board, companies page, global search, competitor queries), or that the pool is `max: 4` per instance |
| **E. Integrity & multi-tenancy** | `tenant-boundaries`, `db.ts` `WRITE_RELATIONSHIPS` + `validateWriteRelationships`, 21 composite workspace-qualified FKs, `audit-tenant-integrity.mjs`, 33-case tenant suite, 6 security documents | COVERED | The one area already strong. Gaps: the FK inventory is only in a document dated at migration `0024`; no skill states the composite-FK migration pattern |
| **F. Security** — injection, least privilege, credentials, PII, auditability, deletion compliance | `security-review`, `docs/security/*`, `secretBox.ts`, token auth with scopes | PARTIAL | No statement of database role/least-privilege posture (the app uses one `DATABASE_URL` with full rights), no PII data classification, no retention policy per table |
| **G. Testing** | `testing-quality`, 21 integration suites, tenant suite, `assert-db-suites.mjs`, CI service container | PARTIAL | No skill covers disposable-database setup, migration replay tests, or the distinction between "suite passed" and "suite ran" (which `assert-db-suites.mjs` exists to enforce) |
| **H. Reliability & operations** — connection failures, retries, pool exhaustion, backup, restore, PITR, monitoring, health, capacity | `docs/database/backup-restore.md` + `backup-restore-drill.mjs`, `docs/engineering/observability.md`, `db.ts` pool error handling, `devops-vercel` | PARTIAL | No RPO/RTO statement, no restore cadence, no pool-exhaustion playbook (pool is 4 per instance, a real ceiling), no capacity planning, no incident runbook for the database |
| **I. Data quality & governance** — canonical ownership, duplicates, reconciliation, retention, classification, lineage, safe cleanup | `domain-modeling` (ownership), `audit-tenant-integrity.mjs` (read-only counts), `docs/security/historical-data-integrity-audit.md` | PARTIAL | No retention or classification policy; no documented duplicate-detection practice; import lineage exists in tables (`import_batches`, `import_rows`) but is not documented as governance |
| **J. Database review** | `code-review` + `security-review` | PARTIAL | No database review checklist: schema review, migration review, index justification, backward compatibility, production readiness |

### Summary

| Verdict | Areas |
| --- | --- |
| COVERED | E |
| PARTIAL | A, B, C, F, G, H, I, J |
| MISSING | D |

Nothing here justifies a second, competing database skill set. `neon-postgres` is the correct primary skill: it is already routed from `AGENTS.md`, already named in the catalog, already bilingual, and its invariants match the code. The work is to make it a real entry point with a routing matrix and to add specialist skills only where a gap is proven below.

## 4. Missing-skill register (initial)

| ID | Capability | Why a new skill rather than an edit | Priority |
| --- | --- | --- | --- |
| DB-S1 | Schema design and evolution for this repository (naming, ids, JSONB, denormalisation, new-table gate, ownership declaration) | `domain-modeling` decides *whether* an entity is right; nothing states *how* a table is written here | High |
| DB-S2 | Query performance and index justification for the known hot paths | No performance guidance exists at all | High |
| DB-S3 | Migration authoring and production safety as a procedure (author → replay → validate → apply) | `neon-postgres` states the rules but not the procedure | High |
| DB-S4 | Database testing: disposable database, replay, negative tenant cases, proving suites ran | `testing-quality` covers the toolchain, not the database loop | Medium |
| DB-S5 | Database operations: backup/restore drill, pool exhaustion, connection failure, monitoring signals, incident steps | `devops-vercel` covers pipelines, not database recovery | Medium |
| DB-S6 | Database review checklist for a diff | `code-review` is general | Medium |
| DB-S7 | Data governance: classification, retention, safe cleanup, lineage | Nothing covers it | Low |
| DB-S8 | PostgreSQL engineering reference for this schema (types, locking, CTEs, catalog queries) | Needed so agents stop writing generic SQL advice | Medium |

Seven specialist skills plus an upgraded primary is more structure than the repository needs if each is thin. Phase 1 has to decide the final shape against real gaps, not against this list. The working assumption is: upgrade `neon-postgres` into the primary router, add specialists only for S1, S2, S3, S4 and S5, and fold S6–S8 into the primary or an existing skill unless evidence proves otherwise.

## 5. Conflicting guidance register (initial)

| ID | Conflict | Sources | Effect |
| --- | --- | --- | --- |
| DB-C1 | Migration count | `README.md` and `docs/README.md` say `0000`–`0024`; `docs/architecture/migration-compatibility-strategy.md` says `0000`–`0024`; `docs/database/overview.md` says `0000`–`0030`; the tree has `0030` | An agent reading the README believes 6 migrations do not exist |
| DB-C2 | Table count | `docs/database/relational-ownership-and-integrity-map.md` says 78 tables at `0024`; the chain produces 79 tables + 1 view | Inventory claims drift from the schema |
| DB-C3 | Which schema file is authoritative | `db/schema.sql` looks like the schema and is applied by `db:apply`; the chain is authoritative and CI only runs `db:migrate` | An agent editing `db/schema.sql` believes it changed the schema |
| DB-C4 | Package manager | CI and `testing-quality` use `bun run`; `README.md`, `docs/database/overview.md` and `package.json` examples use `npm run` | Both work, but a skill that says one is wrong invites a wrong command |
| DB-C5 | Skill coverage claim | `AGENTS.md` requires reading every matching skill and admits discovery varies; nothing enforces it | Agents may claim compliance they did not perform |

These are documentation and guidance conflicts, not application defects. They are carried into Phase 1 and resolved in Phase 4 with evidence, not by deleting whichever copy is older.

## 6. What Phase 1 must decide

1. The final skill set and its names, given the register above.
2. Whether `neon-postgres` keeps its name (it should: `AGENTS.md`, the catalog and the labeler all route to it) and what the primary skill's routing matrix contains.
3. The canonical reference set: which of the existing database documents survive as canonical, which merge, which become historical.
4. How the composite-FK inventory and the application-level relationship inventory stay in sync with the code (`db.ts` `WRITE_RELATIONSHIPS` and `audit-tenant-integrity.mjs` already duplicate it in two places).
