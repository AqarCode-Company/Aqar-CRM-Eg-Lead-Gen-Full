# Database Skills: Validation and Agent Integration

- **Status:** Phase 2 validation and Phase 3 deliverable, verified at `main` = `f0e2baf` (the tree that contains every database skill).
- **What this records:** how each skill was checked, what the checks found, the routing scenarios an agent follows, and what "discoverable" can honestly be claimed here.

## 1. Validation performed

| Check | Method | Result |
| --- | --- | --- |
| Cited repository paths resolve | Extracted every backticked path from the six English skills and tested each against the working tree | 66 citations; every real file resolves. The only unresolved strings are deliberate shorthands (`db.ts`, `NNNN_description.sql`, `api/_lib/*.integration.test.ts`) |
| Cited commands exist | Matched every `node scripts/...`, `bun run ...` and `scripts/*.sh` against `package.json` and the tree | 14 commands, all present |
| Frontmatter is valid and indexable | `node scripts/generate-skills-index.mjs --check` | `Skills index is current.` The generator reads each `SKILL.md` frontmatter and pairs it with its Arabic companion |
| Catalog and disk agree | Same generator | 26 skills on disk, 26 listed in `docs/agents/skills-catalog.md` |
| Arabic companion present for every new skill | Generator pairing + file listing | 6 of 6 database skills have `SKILL.ar.md` |
| Documentation links | `node scripts/check-docs.mjs` | Clean across every Markdown file, except a pre-existing empty `CONTRIBUTING.md` that is not part of this programme (reported, not touched) |
| Schema claims are true | Compared each skill's stated counts against the replay catalog | 79 tables, 950 columns in tables plus 24 on the view, 138 FKs of which 21 composite, 213 indexes, 0 triggers, 0 functions. One earlier error (the "87 composite" claim) was found and corrected in Phase 1 |
| Code claims are true | Re-read the named handlers: `executeWriteOps`, `validateWriteRelationships`, `buildKeysetCursorPredicate`, `getPool`, `tableColumns` | The behaviours the skills describe are present, including the tenant-qualified upsert predicate, the `FOR SHARE` relationship lookups and the `max: 4` pool |

## 2. What the read-through changed

The read-as-a-fresh-agent pass found three things worth fixing and they were fixed in the same phase:

1. `database-schema-design` originally described `is_deleted` as a general convention. Only four tables carry it, so the skill now says so and points at the executor's rule.
2. `database-performance` claimed indexes could serve the region filters. They cannot: the predicate wraps the column in `lower(regexp_replace(translate(...)))`. The skill now says the fix is a stored normalized column, not an expression index guessed at.
3. `database-migrations` described `NOT VALID` as advice. It is the repository's own pattern in `0025`-`0030`, so the skill now cites those migrations as the procedure.

## 3. Routing scenarios

Each scenario is a task an agent could receive, the skills it must load, and the reference it must read first. They are the test of the primary skill's routing matrix: an agent reading only `neon-postgres` should reach the same set.

| # | Task | Load | Read first | Proof it worked |
| --- | --- | --- | --- | --- |
| 1 | "Add a `renewal_date` column to companies" | `neon-postgres`, `database-schema-design`, `database-migrations`, `database-testing` | `architecture-map.md` §4, the last two migrations | Migration replayed from empty; column present in the catalog |
| 2 | "The companies screen takes 6 seconds with 40k rows" | `neon-postgres`, `database-performance` | `architecture-map.md` §4, `getPool`, the companies handler | `EXPLAIN (ANALYZE, BUFFERS)` before and after, on a database with rows |
| 3 | "A user can see another workspace's contacts" | `neon-postgres`, `tenant-boundaries`, `security-review` | `WRITE_RELATIONSHIPS`, `audit-tenant-integrity.mjs`, the tenant suite | A negative test that fails for the right error code |
| 4 | "Write a migration that backfills `current_stage_code`" | `neon-postgres`, `database-migrations`, `database-testing` | `migration-compatibility-strategy.md`, `0000` header | Batched, idempotent, reconciled; replay clean |
| 5 | "Restore the database and tell me it works" | `neon-postgres`, `database-operations` | `docs/database/backup-restore.md`, the drill script | The drill's counts and timings, on an empty target server |
| 6 | "Add a test for the new channel relationship" | `neon-postgres`, `database-testing`, `tenant-boundaries` | the tenant suite's existing cases | Test named so `assert-db-suites.mjs` sees it, and executed |
| 7 | "Review this PR that touches `db.ts` and a migration" | `neon-postgres`, `code-review`, `security-review`, `tenant-boundaries` | the diff, the migration, `WRITE_RELATIONSHIPS` | The six database checks in `code-review` answered |
| 8 | "Add a `renewals` table for a new feature" | `domain-modeling`, `neon-postgres`, `database-schema-design`, `database-migrations` | `domain-ownership-matrix.md`, the six-question gate | Six answers written before any DDL |
| 9 | "Delete this customer's data on request" | `neon-postgres`, `database-operations`, `security-review` | the deletion table and handler, the audit | Approval recorded; audit counts before and after |
| 10 | "The API returns 500s after a database restart" | `neon-postgres`, `database-operations` | `getPool`'s error listener, `crm_db_errors_total` | The signal read, the cause named, no blind pool increase |

Scenarios 1, 3, 5 and 9 are the ones where a wrong answer is expensive; an agent that cannot route one of those must stop and report a missing skill rather than improvise, which `AGENTS.md` now requires.

## 4. Discoverability, stated honestly

What is proven:

- The skills are in the location the repository's own loader reads (`.agents/skills/<name>/SKILL.md` with `name` and `description` frontmatter), and the generated index proves the set is complete and paired with Arabic.
- `docs/agents/skills-catalog.md` lists all 26, and the `Skills index` workflow fails a change that lets the catalog and the directory drift (workflow run on `f0e2baf` succeeded, and `--check` passes locally).
- `AGENTS.md` carries the mandatory routing policy, so an agent that reads the repository instructions is told to load the primary skill and its specialists before touching the database.

What is **not** proven, and must not be claimed:

- That a given coding agent automatically surfaces these skills without reading `AGENTS.md`. There is no automated check for that in this repository, and `AGENTS.md` already says discovery varies by agent and that its routing section is the fallback.
- That an agent follows the route. Nothing enforces reading a skill; the routing matrix, the catalog and the index make the correct route discoverable, they do not compel it.

The honest summary: **discovery is verified mechanically, compliance is not.**

## 5. Missing-skill fallback

`AGENTS.md` requires an agent that cannot load a needed skill to say so in the task summary and name the capability that was therefore unguided, rather than substituting generic advice. The specialist skills repeat the boundary: they point at each other instead of restating, so a missing specialist shows up as a gap rather than as silence.
