# Independent Review of the Database Skills System

- **Status:** Phase 6 deliverable, reviewed at `main` = `f0e2baf`.
- **Stance:** this is written as a principal database architect who did not build the system, checking it against the mission's own questions. Where the review finds a problem it says so, and says whether it was fixed.

## 1. The mission's questions, answered

| Question | Verdict | Evidence |
| --- | --- | --- |
| Is every database task routed to the correct skills? | **Yes, for the ten task types the matrix lists.** The routing table in `neon-postgres` covers schema, SQL, migrations, isolation, performance, testing, operations, review, new entities and data cleanup, and the specialist boundaries say what each must not do | `neon-postgres` §Routing matrix; `skill-validation.md` §3 scenarios |
| Are all relevant existing skills reused? | **Yes.** `tenant-boundaries`, `security-review`, `code-review`, `testing-quality` and `backend-api` were extended rather than duplicated, and `domain-modeling` remains the owner of "should this entity exist" | `skill-plan.md` §4 |
| Were unnecessary skills created? | **Five were created and six were rejected.** The five map to capability areas with a proven gap. The rejected six would each have duplicated an existing skill | `skill-plan.md` §1 |
| Are skills compatible with the actual stack? | **Yes.** Every skill targets PostgreSQL 16 on Neon through `pg`, the custom migration runner, Express 5 and the Vercel adapter. No ORM, Prisma, Drizzle, Supabase or SQL Server appears anywhere | `grep -ri 'prisma\|drizzle\|supabase\|sql server' .agents/skills/` returns nothing |
| Are instructions discoverable? | **Mechanically yes, behaviourally unproven.** The generated index, the catalog gate and the `AGENTS.md` policy make the route discoverable; nothing compels an agent to take it | `skill-validation.md` §4 |
| Are repository-specific rules evidence-backed? | **Yes.** Each skill cites a migration, a handler, a test or a canonical document. The review spot-checked ten claims against the code and all ten held | `skill-validation.md` §1 |
| Are there contradictions between skills? | **One was found and fixed.** `database-schema-design` first described `is_deleted` as universal; only four tables have it. `database-performance` first implied the region filters were indexable; they are not | `skill-validation.md` §2 |
| Are there duplicate documents? | **No, after Phase 4.** The two inventories became one canonical and one historical | `consolidation-report.md` |
| Were important historical decisions preserved? | **Yes.** The integrity map keeps its findings with a scope note; the security remediations are untouched; the archived Firestore specification still explains the text-id and `ownerId` decisions | `documentation-register.md` |
| Are canonical documents easy to find? | **Yes for a database task.** `AGENTS.md` names the entry documents, `architecture-map.md` §9 answers "where does this answer live", and the register classifies everything else | `AGENTS.md`; `architecture-map.md` §9 |
| Are destructive operations protected? | **Yes.** `AGENTS.md` requires approval for drops, down migrations outside a disposable database, data repairs, bulk deletes and restores over live data. `database-operations` refuses to invent a retention policy or a restore claim, and `database-migrations` states that down files are never applied by the runner | `AGENTS.md`; `database-operations`; `database-migrations` |
| Can a new agent understand the architecture without reading dozens of documents? | **Yes, with three documents**: `architecture-map.md`, `discovery.md`, and the primary skill. The map is deliberately written so the third document is optional | `architecture-map.md` §1-§4 |
| Can an agent follow the process without previous conversation context? | **Yes for the process.** Every skill states its discovery steps, its validation and its checklist. The one thing context would add is which of several plausible tasks the user meant, which is not a documentation problem | all six skills |

## 2. Findings the review raised

| # | Finding | Severity | Disposition |
| --- | --- | --- | --- |
| R1 | The integrity map's counts were stale by six migrations, and an agent could have quoted "78 tables" as current | High | Fixed: a scope note in the file names the drift and points at the generated inventory |
| R2 | The object inventory stopped at `0027` and competed with the truth | Medium | Fixed: marked historical, superseded by the generated `schema-inventory.md` |
| R3 | Three documents said the migration chain ends at `0024` | High | Fixed in Phase 4 |
| R4 | Nothing proves an agent loads a skill; the mission asks for mandatory loading and the repository has no such mechanism | High, and **not fixable in documentation** | Stated plainly in `skill-validation.md` §4 and in `AGENTS.md`. The honest position is that the route is mandatory by instruction, not by enforcement |
| R5 | `scripts/check-schema.mjs` could not run outside one machine, and mapped `ownerId` to `owner_id` while the data layer maps it to `workspace_id` | Medium | Fixed: it now runs anywhere, exits non-zero on a real mismatch, and passes on all 18 interfaces. Not wired into CI, because that changes what a pull request must pass |
| R6 | `CONTRIBUTING.md` is an empty file, which fails `check-docs` | Low, outside this programme | Reported, not touched |
| R7 | The relationship inventory lives in three places (`WRITE_RELATIONSHIPS`, the audit script, the security document) and can drift | Medium | Not fixed: a single source would mean generating one from another, which is a code change with its own risk. Every skill now says all three must be updated together |
| R8 | The local replay available in this environment is PostgreSQL 17-19, not the 16 that CI and production run | Medium | Partly resolved: the repository's own CI runs the full chain and the suites on a `postgres:16-alpine` service, and the run on `f0e2baf` succeeded. That is CI evidence, not a local run, and it is labelled as such |

## 3. What the review would still want, and why it is not done

- **A machine check that a database change touched the right skill.** The repository has no way to observe which skills an agent read. A CI check could look for a marker in the PR body, but that would be theatre: it would prove a string was written, not that a skill was read.
- **A single generated relationship inventory.** Worth doing, but it means changing `audit-tenant-integrity.mjs` or `db.ts` to import one list, which is application code and deserves its own change with tests.
- **A local PostgreSQL 16.** The only PG16 in this environment is CI. Anything that needs planner behaviour on 16 has to run there.
- **Refreshing the integrity map's findings against `0030`.** The counts are now covered by the generated inventory and the audit script; the prose findings would need a full re-derivation, and the risk of a stale sentence is now contained by the scope note.

## 4. Verdict

The system meets the mission's structural requirements: a primary routing skill, specialists only where a gap was proven, repository-specific rules that cite their sources, mandatory routing in `AGENTS.md`, one canonical inventory, no destructive cleanup, and validation evidence that names the command that produced it. It does **not** meet the letter of "every agent must load it" because no mechanism in this repository can enforce that, and the documentation says so rather than pretending otherwise.
