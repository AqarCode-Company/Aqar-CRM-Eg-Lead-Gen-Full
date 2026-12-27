---
name: database-schema-design
description: Design or change Aqar CRM tables, columns, constraints, ids, indexes and ownership in the crm schema, from the conventions the replayed chain actually enforces.
---

# Database schema design

## Purpose and scope

How a table is written in this repository. `domain-modeling` decides whether an entity should exist; this skill decides what it looks like and what makes it safe. It owns the shape - columns, keys, constraints, indexes, names - and the rules that hold at the database rather than in a handler. It does not own the migration file or its replay (`database-migrations`), the index for a query that already exists (`database-performance`), the tenant model itself (`tenant-boundaries`), or whether the concept deserves to be an entity at all (`domain-modeling`).

## When to activate

A new table, a new column, a new constraint or index, a change to an id strategy, a lookup/reference table, a JSONB or array column, or a review of any of those.

Not for: deciding whether a concept deserves to be an entity (`domain-modeling`), writing the migration file (`database-migrations`), or choosing an index for a query that already exists (`database-performance`).

## Required investigation

1. Read `docs/database/architecture-map.md` §4 and confirm no existing table already owns the concept.
2. Read the two nearest existing tables in `db/migrations` and copy their shape, not a generic template.
3. Re-measure any count you intend to quote. Every number below is a snapshot at the version named beside it; replay the chain and read the catalog before quoting one as current.
4. Check `docs/architecture/domain-ownership-matrix.md` for the domain that owns the entity, and `docs/database/schema-inventory.md` for the tables that exist.
5. Search `WRITE_RELATIONSHIPS` in `api/_lib/db.ts` and `scripts/audit-tenant-integrity.mjs`. A relationship is declared in three places and all three are consulted.
6. Find every seed that writes to the table you are changing (`apps/growth-operations/features/crm/seed*.ts` and its test). A seed is a write path that runs during first sign-in, so a constraint change is a seed change.
7. Read the constraint's own lock and validation behaviour before choosing how to add it (`database-migrations`).

## Engineering principles

- **The database is the last line, not the first.** A rule that matters is expressed as a constraint. A handler that remembers it is a rule that survives until the next handler.
- **Tenant scope is structural.** `workspace_id` on every tenant table, an index that begins with it, and composite foreign keys that make a cross-tenant write impossible rather than discouraged.
- **A rule here is not retroactive.** `0001` created the competitor tables with single-column references, before `0016`, `0018` and `0025` established the composite key, so those children could name a parent in another workspace and only the write path stopped them; `0037` closed it as `NOT VALID`, and `tests/competitor-tenant-fks.test.ts` pins the family. When you state a rule, check the oldest migrations for the tables that predate it rather than assuming the convention reaches back.
- **No triggers and no stored functions.** All behaviour is TypeScript, so a trigger is a decision that changes the conventions table below, not a local choice.
- **Enumerations are check constraints, not PostgreSQL enum types.**
- **Immutability is bought with construction, not convention.** See § *Immutability by construction*.
- **Every index has a named query.** An index nobody can point at is write cost with no read benefit.
- **A derived value is computed in the statement that writes it.** A counter, a running total or a last-write timestamp that is read in one statement and written back in another loses the slower writer's older value: two workers each read, each write, and the last write wins with the staler number. Count inside the `UPDATE` (a CTE or a subquery in the same statement), and make it monotonic where the underlying rows only move forward (`greatest(stored, new)`). Three instances in one day: `last_contact_at` written back from a client read, the company region triple checked against a snapshot, and `crm.jobs` counters and status where a slow worker reported `done = 2` with three terminal items and could reopen a finished job. A wrong counter is a wrong number; a reopened row is work picked up again.
- **A count is a fact about the tree.** Quote it with the version it was measured at, or do not quote it.

## Verified conventions

Read from the live catalog of the replayed migration chain, not from memory. A count here is a snapshot with the version it was measured at; the chain moves and the number does not, so re-measure before quoting one as current.

| Convention | What it means here | Evidence |
| --- | --- | --- |
| Schema | Everything lives in `crm`. The abandoned `public.*` tables are untouched. | `db/schema.sql` header; `scripts/apply-schema.mjs` reports `publicTables` |
| Names | Plural snake_case tables, snake_case columns, one `id` per table | `db/migrations/**` |
| Identity | `id text primary key`. Values are UUIDs generated server-side (`randomUUID()`), except identity tables where the id **is** the Firebase uid | `api/_lib/db.ts`; `crm.users`, `crm.workspaces` |
| Client-supplied ids | The generic write path takes an `id` from the caller, which is why the upsert carries an ownership predicate | `executeWriteOps` |
| Tenant column | `workspace_id text not null references crm.workspaces(id) on delete cascade`, plus an index beginning with `workspace_id` | live catalog; 66 tenant foreign keys at `0030` |
| Referenced tables | Add `unique (workspace_id, id)` so a composite foreign key can point at it | `companies_workspace_id_id_uidx`; migrations `0025`–`0030` |
| Relationships | Either a composite `(workspace_id, <col>)` foreign key, or an entry in `WRITE_RELATIONSHIPS` — never neither | `db.ts`; `docs/security/generic-write-relationship-integrity.md` |
| Version-qualified keys | When a child points at a row *inside a version* of a versioned parent, the key carries the version: the parent gets `unique (workspace_id, <parent>_version_id, id)` and the child's foreign key repeats all three columns. A workspace-qualified key alone would still let a stage from version 2 be attached to a run of version 3 | migration `0036`: the unique on `workflow_stage_definitions (workspace_id, template_version_id, id)`, the `workflow_transition_rules` foreign keys that repeat it, and `workflow_stage_runs` → `workflow_instances (workspace_id, id, template_version_id)` |
| Timestamps | `created_at timestamptz not null default now()`; `updated_at` where the record changes (46 tables at `0030`) | live catalog |
| Soft delete | Only `companies`, `competitors`, `contacts`, `opportunities` carry `is_deleted` / `deleted_at`. The generic executor soft-deletes when the column exists and refuses hard delete elsewhere | `db.ts` `executeWriteOps`; `docs/security/generic-delete-lifecycle-policy.md` |
| Reference data | Bilingual by design: `code`, `name_ar`, `name_en`, `is_active`, `sort_order` | `crm.sectors`, `crm.countries`, `crm.regions`, `crm.pipeline_stages` |
| Enumerations | `check (col = any (array['a','b']))`, not PostgreSQL enum types | 79 check constraints at `0030` |
| JSONB | Used for snapshots and payloads (`audit_logs.previous_values`, `assistant_proposals.payload`, `campaigns.settings`, `saved_views.filters`). Validated in TypeScript at write time; **no GIN index exists anywhere in the schema** | live catalog |
| Arrays | `text[]` for tag ids, scopes, flags. A foreign key cannot express them, so they are validated in `validateWriteRelationships` | `companies.tag_ids`; `WRITE_RELATIONSHIPS` |
| Indexes | 213 at `0030`; partial indexes for conditional hot paths (`channel_feeds_due_idx … where direction = 'in'`, `channel_handoffs_open_idx … where resolved_at is null`) | live catalog |
| Triggers and functions | None. All behaviour is in TypeScript. Do not add a trigger. A requirement that seems to need one is a decision that changes this row: update it, the counts in `docs/database/schema-inventory.md`, and the note in `database-performance` in the same commit, because every skill and document that says zero becomes wrong the moment the trigger lands. | source review through `0036`: 0 triggers, 0 `crm` functions; current chain replay remains pending |
| Global tables | `crm.website_pricing_*` are intentionally not workspace-scoped and only dedicated admin handlers write them | migration `0017`, `0022`; `websitePricing.ts` |

## Implementation guidelines

### Workflow

1. Read `docs/database/architecture-map.md` §4 and confirm no existing table already owns the concept.
2. Read the two nearest existing tables in `db/migrations` and copy their shape, not a generic template.
3. Write the six answers above.
4. Draft the DDL: table, tenant column, composite unique, indexes, checks, foreign keys.
5. Hand the DDL to `database-migrations` for the file and the replay.
6. Add the negative test in `database-testing` if the table has relationships or a tenant boundary.

### Naming the objects

| Object | Pattern | Example |
| --- | --- | --- |
| Primary key | `<table>_pkey` (default) | `companies_pkey` |
| Unique | `<table>_<cols>_key`, or `_uidx` for a unique index | `assistant_skills_workspace_id_slug_key`, `companies_workspace_id_id_uidx` |
| Foreign key | `<table>_<col>_fkey`, or `<table>_workspace_<parent>_fk` for a composite | `activities_workspace_id_fkey`, `campaign_targets_workspace_company_fk` |
| Check | `<table>_<col>_check` | `campaign_sends_channel_check` |
| Index | `<table>_ws_<purpose>_idx` | `companies_ws_updated_idx` |

### The new-table gate

`AGENTS.md` forbids adding product entities before domain ownership, lifecycle, authorization and migration review. In practice, a new table needs all six of these written down before the migration is drafted:

1. **Owner.** Which domain owns it, from `docs/architecture/domain-ownership-matrix.md`.
2. **Tenant.** `workspace_id`, or a written justification for a global table and the admin-only writer that will guard it.
3. **Lifecycle.** Create, update, archive, delete. Soft delete or hard, and who may do it.
4. **Relationships.** Each one composite-FK or `WRITE_RELATIONSHIPS`, and why.
5. **Access.** Which actions read and write it, and whether they go through the generic path or a handler.
6. **Migration and rollback.** The migration, its down file, and what happens to existing rows.

If any of the six is missing, the answer is a design question for the user, not a migration.

### Seeds and reference data

A seed is a write path with the same constraints as any handler, and it fails louder: it runs inside first sign-in for a brand-new workspace, so one rejected row leaves the user on the error screen with no workspace at all.

- **A seeded parent is written before its children.** `apps/growth-operations/features/crm/seedRegions.ts` writes the region list as one ordered batch, so the order of that array is part of the contract, not a formatting choice.
- **A seeded row satisfies every hierarchy rule the database enforces.** `crm.regions` allows one level: a governorate has no parent, a city's parent is a governorate, an area's parent is a city, and the parent sits in the same country.
- **A seed edit is a schema-shaped change.** When a constraint lands, re-read every seed that writes to that table. Commit `08d2dee` added the region chain rule and three seeded rows violated it, which broke first sign-in for every new workspace until `2f662b7` rewrote the list; the fix split the regions into their own module so the order could be stated once.
- **The seed carries its own test.** `apps/growth-operations/features/crm/seedRegions.test.ts` asserts the level, the parent's level, the shared country and the insert order without touching a database, so a bad row fails in CI instead of in a signup.
- **The mechanism, when you need to convince someone:** `docs/database/worked-failures.md` records this failure end to end, including why one bad row rejected the whole batch and why the symptom appeared in the browser audit.

### Upsert conflict clauses

`on conflict ... do update` decides which columns a second write is allowed to change. The tenant column is never changed by accident: when a conflict branch writes it, that is an ownership repair, and it has to be deliberate, constrained and tested.

- **Only mutable columns, unless the ownership write is the point.** The generic executor's conflict branch refreshes the record's own columns and carries `where crm.<table>.workspace_id = excluded.workspace_id`. A specialized upsert that assigns `workspace_id = excluded.workspace_id` is rewriting ownership, not refreshing a row.
- **When it is the point, say so and bound it.** `api/_lib/channelFeeds.ts` does exactly that for `crm.channel_feed_nights`: the feed owns its nights and its workspace is derived from the verified feed row, so the conflict rewrite repairs a corrupt legacy child rather than reassigning caller-supplied ownership (`8d0ee1d`). The composite foreign key `channel_feed_nights_workspace_feed_fk` (`(workspace_id, feed_id)` → `crm.channel_feeds`, added in `0027`, validated in `0030`) makes a move into any workspace other than the feed's impossible, and `tests/integration/dbTenantBoundary.postgres.test.ts` asserts the repair.
- **A repair is not a licence for a caller-supplied owner.** The distinction is caller-supplied ownership, which is refused, versus ownership derived from a verified parent, which may be repaired. If the value comes from the request, it never enters a conflict clause.
- **The constraint is part of the argument, not an accident.** Drop `channel_feed_nights_workspace_feed_fk` and the same clause moves rows between tenants. A migration that adds such a clause ships with the constraint that bounds it.
- **The rule needs a guard.** A test that fails when the assignment appears, or when the repair stops happening, is what keeps the distinction alive; a comment does not survive the next refactor.

### Rows that reference the tenant root

A table whose `workspace_id` references `crm.workspaces` cannot be written before the tenant row exists, and the write that trips over this is rarely the handler: it is the pre-handler write, the limiter row, the audit row, the metric row.

- **Provision first, then write.** `crm.api_rate_limits` gained `api_rate_limits_workspace_fk` in `0031`, and the `/api/db/*` limiter wrote its first row before the tenant existed; the `23503` surfaced as a 503, not as a schema error. The email and Sheets callers already called `ensureWorkspaceFor(auth)` first. See `database-operations` § *Rate limiting and static analysis*.
- **A pre-handler write is part of the schema contract.** If it inserts into a table with a tenant foreign key, it inherits that table's ordering rule, and the guard belongs in a test that fails when a new call site skips the provisioning step.

### References whose target carries a level

`crm.companies.governorate_id`, `city_id` and `area_id` all point at `crm.regions`, and every region row carries `level` in (`governorate`, `city`, `area`). A single-column reference proves the row exists, not that it is the right kind of row: a city id in `governorate_id` is a valid reference and a wrong answer, and no statement fails.

- **A level is not a foreign key.** PostgreSQL cannot reference a partial unique index, so `unique (workspace_id, id) where level = 'governorate'` is not a target an FK can use. The level lives in the write path, and the workspace's own rows are what it reads: an area's parent may be a city or a governorate - this database holds both shapes - so the parent row's level decides the city and the governorate, and a rule's constants only fill what the rows cannot. Assuming the parent is the governorate stores a city id where a city belongs; assuming it is the city stores a city the area does not hang off.
- **Read a stored id at the level its row has.** Rows written before the rule was fixed are still there. Resolve each id, check its level, and re-slot a city found in `governorate_id` as the city, deriving the governorate from the parent chain. That repairs the display and the next edit without a data migration. A repair migration is still the right move when the wrong level changes a decision rather than a label.
- **The audit already counts it.** `scripts/audit-tenant-integrity.mjs` reports `companies` rows whose `governorate_id` resolves to a row that is not a governorate, whose `city_id` is not a city, or whose area's parent is not its city. A count it reports while the write path still produces those rows is a rule with no enforcement behind it: read that count against the writers, not only against zero.
- **A parent chain can point back at itself.** `regions.parent_id` has no foreign key and nothing checks the chain, so two rows can each be the other's parent, or a row its own. Every walk up that chain needs a visited set and a test that would hang without it: with no guard the walk never ends and whichever screen renders the list freezes. The case lives in `apps/growth-operations/features/crm/location.ts` and `apps/growth-operations/features/crm/crm-core.test.ts`.

### Immutability by construction

For append-only or versioned tables, the cheapest guarantee is that no code path can write the row
at all. `crm.workflow_*` is the worked example: published versions have no update action, revision
always inserts a new draft, and the definition tables are absent from the generic write allowlist, so
there is no statement to write. A source-shape test pins it
(`tests/integration/workflows.integration.test.ts`, "workflow definition immutability by
construction": the only write to a version is the `status = 'published'` flip). That test is what
replaced the trigger the first design carried, and it is the trade this repository made: a trigger
enforces a rule against every writer including future ones, while a test enforces it against the
writers that exist and is visible in the code review of the next one. Choose the test only when the
tables are also unreachable from the generic write path; otherwise the rule needs the database.

## Anti-patterns

- A table without `workspace_id`, with isolation left to the screen.
- A composite FK pointing at a table that has no `unique (workspace_id, id)`.
- Adding a relationship to the database but not to `WRITE_RELATIONSHIPS` (or the reverse). Both are consulted; `scripts/audit-tenant-integrity.mjs` keeps a third copy.
- A JSONB column used as the only filter for a hot path, with no index that can serve it.
- A PostgreSQL enum type where every other enumeration in this schema is a check constraint.
- Copying a table shape from another product instead of from the neighbouring migration.
- Adding a hierarchy or level constraint and leaving the seed that writes that table untouched, so a new workspace fails on its first sign-in.
- A conflict branch that writes `workspace_id` without saying which verified parent the value comes from, so the next reader cannot tell a repair from an adoption.

## Security considerations

- The tenant boundary is the security boundary. A table without `workspace_id` pushes isolation into the screen, and a missing composite foreign key turns an ordinary bug into a cross-tenant read.
- A global table has no tenant boundary to fall back on. `crm.website_pricing_*` are global by design and only dedicated admin handlers write them; a new global table needs the same written justification and the same admin-only writer named before the migration is drafted.
- JSONB payloads (`assistant_proposals.payload`, `campaigns.settings`, `saved_views.filters`, `audit_logs.previous_values`) hold customer content. A new JSONB column states what validates it and what its retention is, because a payload column is where data that nobody classified accumulates.
- Never place a secret, a token, a connection string or a credential in a column outside the table that owns it. `ASSISTANT_ENCRYPTION_KEY` seals provider keys at rest and the sealed value never appears in a log, a snapshot or an audit row.
- A soft-deleted row is still a row. `is_deleted` keeps data out of the product's queries; it does not remove it from a backup, an export or a support lookup.
- A schema that cannot express a rule invites a screen that tries to enforce it, which is how a missing constraint becomes an authorization bug.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| The table matches the convention | The replayed catalog: columns, constraints and indexes for that table |
| Relationships are safe | Composite FK present, or `WRITE_RELATIONSHIPS` entry plus a passing negative test |
| The index serves something | The query it serves, named |
| Nothing else broke | Migration replay on a fresh database |

- The negative case exists for every relationship and every tenant boundary: a write that should be refused, asserted to be refused (`database-testing`).
- `node scripts/check-db-counts.mjs` passes, because the counts stated in this skill and in the database documents are checked against `db/migrations/`.
- A seed that writes to the table has a database-free test that fails on a bad row (`apps/growth-operations/features/crm/seedRegions.test.ts` is the pattern).

## Definition of done

The table is done when every box below is true, and the migration that creates it has been replayed on a fresh database.

- [ ] The concept has no existing owner in the ownership matrix.
- [ ] `workspace_id` present, or the global exception justified with its admin-only writer.
- [ ] `unique (workspace_id, id)` where the table is referenced.
- [ ] Every relationship is enforced by the database or by the write validator, and the validator list was updated in both places it lives.
- [ ] Timestamps follow the convention; `is_deleted` only where the lifecycle needs it.
- [ ] Enumerations are check constraints, not enum types.
- [ ] JSONB and array columns state what validates them.
- [ ] No trigger, no stored function.
- [ ] Every index has a named query.
- [ ] The down migration exists and is honest about what it destroys.
- [ ] Every `on conflict ... do update` names only mutable columns, or the ownership write it makes is a repair bounded by a composite foreign key and covered by a test.
- [ ] Every seed that writes to this table satisfies its hierarchy and is written parent-first, with a test that says so.

## External references

Primary sources for the rules above, checked against PostgreSQL 16, which is what this repository runs on Neon through `pg`:

- Cross-row rules cannot be a `check`: a `check` may only reference the row being written, so hierarchy and ownership rules belong in `unique`, `exclude` or `foreign key` constraints, or in the write validator. [PostgreSQL 16, constraints](https://www.postgresql.org/docs/16/ddl-constraints.html)
- A composite foreign key needs a matching unique constraint on the referenced columns, which is why a referenced table carries `unique (workspace_id, id)`. [PostgreSQL 16, unique constraints](https://www.postgresql.org/docs/16/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS)

## Related skills

`neon-postgres`, `domain-modeling`, `database-migrations`, `database-testing`, `tenant-boundaries`.
