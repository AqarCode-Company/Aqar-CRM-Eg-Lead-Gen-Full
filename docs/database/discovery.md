# Database Discovery: Verified Technology Profile and File Inventory

- **Status:** Phase 0 deliverable, verified against `main` at `f2ceb19`.
- **Scope:** historical discovery from `main` at `f2ceb19`, with workflow migration `0036` reconciled from source. The live catalog counts below are the replay baseline through `0030`; later DDL changes are listed separately and still need a fresh disposable replay for catalog verification.
- **Method:** static inspection of repository source plus a disposable PostgreSQL replay through `0030` (see "Executed evidence"). No hosted database was contacted, no customer data was read, and no secret was printed.

## 1. Verified technology profile

| Question | Verified answer | Evidence |
| --- | --- | --- |
| Database engine | PostgreSQL. CI and local rig run 16; the production host is Neon. | `.github/workflows/ci.yml` service `postgres:16-alpine`; `docs/development/dev-rig.md`; `db-migrations.yml` pins host `ep-dark-bread-bda1lab7-pooler.c-8.us-east-2.aws.neon.tech` |
| Driver | `pg` (node-postgres) 8.x, `Pool` in the API, `Client` in scripts | `package.json` `"pg": "^8.23.1"`; `api/_lib/db.ts` `new Pool`; `scripts/apply-migrations.mjs` `new pg.Client` |
| Access path | Server-only. The browser never holds a connection; every read and write goes through `/api/db/<action>`. | `api/db/[action].ts`; `src/services/pgClient.ts`; `README.md` line 12 |
| Runtime adapters | Express 5 (`server.ts`) and Vercel functions (`api/**`), sharing `api/_lib/` | `server.ts`; `vercel.json`; `api/db/[action].ts` comment on the 12-function Hobby limit |
| Schema | One schema, `crm`. The abandoned `public.*` tables from an earlier attempt are deliberately untouched. | `db/schema.sql` header; `scripts/apply-schema.mjs` reports `publicTables` |
| Identity | Firebase Auth ID token, verified server-side, UID is the workspace id; `aqc_` API tokens for machine callers with action and scope allow-lists | `api/_lib/db.ts` `authenticateRequest`; `api/_lib/tokenAuth.ts`; `docs/security/action-level-authorization-matrix.md` |
| Tenant model | `workspace_id` column on every owned table; tenant root `crm.workspaces`; no membership/role table exists in the schema | live catalog; `docs/database/relational-ownership-and-integrity-map.md` §2 |
| Pool | `max: 4`, idle 30s, connect timeout 10s, `ssl` off for loopback/`sslmode=disable`, otherwise `rejectUnauthorized: false`; an `error` listener counts and logs idle-client failures | `api/_lib/db.ts` `getPool` |
| Migration framework | None. A custom runner over numbered SQL files with a `crm.schema_migrations` ledger. | `scripts/apply-migrations.mjs` |
| Migration set | 31 up files `0000`–`0030`, each with a paired `.down.sql` (31 down files, no orphan) | `db/migrations/` |
| Migration runner guarantees | One transaction per migration, ledger row in the same transaction, `pg_advisory_xact_lock(811194, 1)` to serialise runners, version re-check after the lock, `--dry-run` performs no write even when the ledger is absent | `scripts/apply-migrations.mjs`; `.github/workflows/ci.yml` step "Verify migration dry-run performs no database writes" |
| Down migrations | Present for every version, never applied by the runner. `0000_base_schema.down.sql` refuses to run while `crm.companies` holds rows, then drops the whole `crm` schema. | `scripts/apply-migrations.mjs`; `db/migrations/0000_base_schema.down.sql` |
| Production migration path | Manual `workflow_dispatch` on `main` only, host-pinned, `APPLY` confirmation input for apply mode, `concurrency: production-postgres-migrations` | `.github/workflows/db-migrations.yml` |
| Local database | `scripts/rig-up.sh` fetches a PostgreSQL server from the `embedded-postgres` npm package into `/tmp/rig/pgembed`, applies `db/schema.sql` then the migrations, seeds one workspace, starts the auth emulator and the app | `scripts/rig-up.sh`; `docs/development/dev-rig.md` |
| Test database | CI creates `aqar_test` (service container) for migrations and integration suites, plus a separate `security_test` database for the tenant-boundary suite | `.github/workflows/ci.yml` |
| Package manager | pnpm 12.23.0 (`packageManager` in `package.json`), installed in CI through `pnpm/action-setup` with `pnpm install --frozen-lockfile`; `pnpm-lock.yaml` committed and `pnpm-workspace.yaml` is the workspace file; every script runs as `pnpm run <script>` | `.github/workflows/*.yml`; `pnpm-lock.yaml`; `pnpm-workspace.yaml`; `package.json` |
| CI gates that touch the database | typecheck, server typecheck, dry-run no-write check, `db:migrate`, `audit:tenant-integrity`, `test:postgres` on an isolated database, full vitest, `assert-db-suites.mjs` (fails a green run whose DB suites skipped), style, build | `.github/workflows/ci.yml`; `scripts/assert-db-suites.mjs` |
| Legacy persistence | Firestore is legacy. `firestore.rules` and `firebase.json` remain and are linted, `scripts/migrate-firestore.mjs` and `scripts/dump-firestore.py` exist, and `docs/archive/firestore-security-spec-phase-0.md` is archived. No `firebase/firestore` SDK import remains in `src/` or `api/`. | `firestore.rules`; `grep -rn "firebase/firestore" src api server.ts` returns nothing |
| Encryption at rest for assistant provider keys | `ASSISTANT_ENCRYPTION_KEY`, base64 of 32 random bytes, seals provider keys; changing it makes stored keys unreadable | `.env.example`; `api/_lib/secretBox.ts` |

### What is *not* in this repository

No ORM, no query builder, no migration framework, no database abstraction layer, and no client-side database driver. SQL is written as SQL in `api/_lib/*` and executed through `pg`. Any guidance that introduces Prisma, Drizzle, Supabase, EF Core, SQL Server or an ORM is incompatible with this repository as it stands.

## 2. Live schema facts (from a disposable replay)

Produced by applying the full chain to a fresh database, then reading `information_schema` and `pg_catalog`:

| Measure | Value |
| --- | --- |
| Tables in `crm` | 79 |
| Views in `crm` | 1 (`crm.inbox_items`) |
| Columns | 950 across the 79 tables, plus 24 on the view |
| Primary keys | 79 |
| Foreign keys | 138: 21 workspace-qualified composites (`FOREIGN KEY (workspace_id, …) REFERENCES …(workspace_id, id)`), 66 tenant-only (`workspace_id` → `crm.workspaces(id)`), 51 plain `id` references |
| Unique constraints | 24 |
| Check constraints | 79 |
| Indexes | 213 |
| Triggers | 0 in the replayed baseline; migration `0036` adds none |
| Stored functions in `crm` | 0 |
| `NOT VALID` constraints remaining | 0 (migration `0030` validated the fifteen added by `0025`–`0029`) |

Tables with no `workspace_id`, and why:

| Table | Why it is not workspace-scoped |
| --- | --- |
| `crm.workspaces` | It is the tenant root |
| `crm.users` | Global identity mirror of the Firebase user |
| `crm.schema_migrations` | Runner ledger |
| `crm.website_pricing_plans`, `crm.website_pricing_history`, `crm.website_pricing_addons`, `crm.website_pricing_addon_history` | Intentionally global; only the dedicated admin handlers may write them |
| `crm.social_data_deletion_requests` | Platform-level deletion requests |

### `db/schema.sql` is a partial snapshot, not the schema

`pnpm run db:apply` applies `db/schema.sql`; `pnpm run db:migrate` applies the chain. Replaying `db/schema.sql` into an empty database yields **34 tables and 90 indexes**, a strict subset of the 79 tables the chain produced at the replayed version, with no table that the chain lacks. CI runs `db:migrate` only. Treat the snapshot as a convenience for the base CRM tables and the migration chain as the source of truth.

## 3. Data-access architecture

`api/_lib/db.ts` (2 670 lines) is the single data API. It is mounted twice, by `server.ts` for Express and by `api/db/[action].ts` for Vercel, so there is one implementation. 124 actions are served through it (`api/_lib/dbActions.ts`, kept in sync with the switch by `dbActions.test.ts`).

Verified patterns that any new database work has to match:

1. **Collection allow-list.** `COLLECTIONS` maps a client collection name to `{ table, scope }`, where scope is `workspace_id` or `id`. `resolveCollection` throws 400 for anything else. Table names never come from the request.
2. **Column allow-list.** `tableColumns()` reads `information_schema.columns` once per table and caches it; an unknown field is a 400, never a silently ignored write.
3. **Parameterised SQL everywhere.** Values are bound (`$1…$n`). Identifiers are interpolated only after the allow-list check.
4. **Server-owned identity.** `workspace_id` / `owner_id` / `ownerId` are refused unless they equal the authenticated UID, and are then ignored rather than persisted (`IMMUTABLE_OWNERSHIP_FIELD`). ID-scoped collections (`users`, `workspaces`) are self-only.
5. **Tenant-qualified upsert.** A generic `set` compiles to `on conflict (id) do update … where crm.<table>.workspace_id = excluded.workspace_id returning id`; zero rows returned is a 409 `WORKSPACE_CONFLICT`. A foreign tenant's row can never be adopted.
6. **Relationship validation before persistence.** `WRITE_RELATIONSHIPS` declares, per table, which columns are relationships and to which table; `validateWriteRelationships` resolves every referenced id inside the caller's workspace, `FOR SHARE`, with soft-deleted parents refused, plus cross-entity rules (activity contact/opportunity must belong to the same company, region hierarchy governorate→city→area inside one country, opportunity stage must match its sector and code).
7. **Lifecycle-aware delete.** Soft delete when the table has `is_deleted`; hard delete only for `saved_views`; everything else is refused with `LIFECYCLE_DELETE_REQUIRES_HANDLER`. Each path writes a `crm.audit_logs` row.
8. **Demo workspace is read-only** at the executor, not in the screen (`DEMO_READ_ONLY`), and `is_demo` itself is server-controlled.
9. **Keyset pagination** with a deterministic `id DESC` tie-breaker (`buildKeysetCursorPredicate`), `MAX_LIMIT = 5000`.
10. **Rate limiting in the database** (`consumeApiRateLimit`, `crm.api_rate_limits`, migration `0023`), failing closed when the table is missing.

## 4. Database file inventory

### Schema and migrations (`db/`)

| Path | What it is |
| --- | --- |
| `db/migrations/0000_base_schema.sql` | Base schema reconstructed with `pg_dump` from production before `0001`, wrapped in a `DO` block that is a no-op when `crm.companies` exists. 19 tables. |
| `db/migrations/0001`–`0030` (up + down) | Feature migrations: competitor intelligence, assistant (4 files), field sources, campaigns, comms, ICP, jobs, social (2), channels, template screen, demo flag/workspace, chatbot (2), website pricing (2), channel feeds (2), work matching, API rate limits, workspace-qualified FKs (`0025`–`0029`) and their validation (`0030`). |
| `db/schema.sql` | Partial snapshot (34 tables), applied by `pnpm run db:apply` |

### Server data layer (`api/`)

| Path | Role |
| --- | --- |
| `api/_lib/db.ts` | The data API: identity, allow-lists, generic CRUD, relationship validation, dashboard/board/paging/search, competitor and market queries, rate limiting, audit |
| `api/_lib/dbActions.ts` | The 124-action list, cross-checked against `db.ts` by `dbActions.test.ts` |
| `api/db/[action].ts` | The Vercel adapter for every `/api/db/<action>` route |
| 29 modules under `api/_lib/` containing `crm.` SQL | Domain handlers that own their own statements: `campaigns`, `comms`, `jobs`, `channels`, `channelInbound`, `channelFeeds`, `messageTemplates`, `social*`, `assistant*`, `proposalApply`, `prospects`, `workMatching`, `websitePricing`, `websiteAddons`, `chatbot*`, `mediaStore`, `tokenAuth`, `metrics` |
| `api/_lib/proposalApply.ts` | Applies an assistant proposal inside a transaction against a locked row |

### Scripts (`scripts/`)

| Path | Role |
| --- | --- |
| `scripts/apply-migrations.mjs` | Migration runner (ledger, advisory lock, `--dry-run`) |
| `scripts/apply-schema.mjs` | Applies the `db/schema.sql` snapshot |
| `scripts/verify-migrations-dry-run.mjs` | Proves the dry-run writes nothing, against a fresh disposable database |
| `scripts/assert-db-suites.mjs` | Fails CI when the database suites skipped instead of ran |
| `scripts/audit-tenant-integrity.mjs` | Read-only `REPEATABLE READ` audit of declared FKs, 21 application-level relationships, 6 consistency rules and 3 domain rules; aggregate counts only; refuses a remote host without `sslmode=verify-full` |
| `scripts/check-schema.mjs` | Compares `src/types/crm.ts` interfaces with live columns. **Local-only:** it hard-codes `/home/sandbox/aqar/src/types/crm.ts` and `/home/sandbox/.neon/dburl`, so it cannot run in CI or on another machine. |
| `scripts/backup-restore-drill.mjs` | Dumps a database, restores into an empty scratch database on another server, compares per-table row counts and spot rows |
| `scripts/rig-up.sh` | Local rig: embedded PostgreSQL, schema, migrations, auth emulator, seeded workspace, app |
| `scripts/seed-dev-workspace.mjs`, `seed-assistant-providers.ts`, `seed-competitors.mjs` | Seed data, all workspace-scoped and local-only |
| `scripts/import-egypt.ts`, `import-prospects.ts`, `import-saudi.ts` | Data importers that write through the API/data layer |
| `scripts/migrate-firestore.mjs`, `dump-firestore.py` | Legacy Firestore export/migration tooling |
| `ops/alerts.json`, `scripts/check-alerts.mjs` | Alert definitions and the checker that reads the metrics endpoint |

### Tests

| Path | What it proves |
| --- | --- |
| `tests/integration/dbTenantBoundary.postgres.test.ts` (1 014 lines, 33 cases) | Cross-workspace reads/writes/upserts/deletes, ownership immutability, demo read-only, region and stage invariants, campaign target ownership, social/channel/campaign/job FK boundaries, legacy cross-workspace child rows |
| 21 `*.integration.test.ts` suites under `api/_lib/` | Domain handlers against a real PostgreSQL |
| 66 unit/contract suites under `api/_lib/` | Handlers, allow-lists, cursors, auth, rate limits, OpenAPI |
| `tests/crm-core.test.ts`, `tests/firestore-rules-contract.test.ts`, `tests/alerts.test.ts` | Client contracts and rules lint contract |
| `e2e/journey.mjs` | One end-to-end journey through the running app |

### CI and operations

`.github/workflows/ci.yml` (database gates listed above), `db-migrations.yml` (manual production migration), `e2e.yml`, `codeql.yml`, `release.yml`, `labels.yml`, `pr-labeler.yml`. `.github/labeler.yml` maps `db/**`, `api/_lib/db*` and `docs/database/**` to the database area label.

## 5. Executed evidence

Run on a disposable PostgreSQL server started from the `embedded-postgres` npm package on `127.0.0.1:55432`. This is the same mechanism `scripts/rig-up.sh` uses. Nothing hosted was contacted.

| Command | Result |
| --- | --- |
| `node scripts/apply-migrations.mjs` on an empty database | Verified historical replay applied 31 migrations and reported `crmTables: 80` (79 tables + the view) at `0030`. Later source adds `0034` (`crm.ideas`), `0035` (rate-limit FK validation), and `0036` (nine workflow tables); expected current total is 89 tables plus the view, pending replay verification. |
| Same command a second time | `applied: []` in the verified `0030` replay — the ledger makes it a no-op |
| `node scripts/apply-migrations.mjs --dry-run` on the migrated database | `wouldApply: []` for the verified `0030` replay; later migrations remain pending verification |
| `node scripts/apply-schema.mjs` on a fresh database | `crmTables: 34`, `crmIndexes: 90`, `publicTables: []` |
| `node scripts/audit-tenant-integrity.mjs` against the migrated database | 138 foreign keys, 21 application relationships, 6 consistency rules, 3 domain rules audited; 0 findings on an empty schema; read-only |
| `node scripts/check-docs.mjs` | `docs: clean (122 markdown files checked)` — the documentation link gate passes at this baseline |

Not executed here, and why: the vitest suites and the tenant-boundary suite need the repository's own dependency tree (`pnpm install`), and the backup/restore drill needs a second PostgreSQL server. Both are CI-executed and remain to be reproduced in Phase 5 on a disposable database.

## 6. Local version caveat

The embedded package available in this environment is PostgreSQL 19, while CI and production are 16. The replay proves the chain is valid SQL and the catalog claims above are real; it does not prove 16-specific behaviour. Any Phase 5 validation that depends on planner or server-version behaviour has to run on 16, which is what CI provides.

## 7. Corrections this discovery makes to existing documentation

| Claim found in the repository | Verified value |
| --- | --- |
| "78 tables" (`docs/database/relational-ownership-and-integrity-map.md`, scope `0000`–`0024`) | 79 tables + 1 view at `0030` |
| "25 versioned migrations (`0000`–`0024`)" (`docs/README.md`), "`0000`–`0024`" (`README.md`, `docs/architecture/migration-compatibility-strategy.md`) | 31 migrations, `0000`–`0030` |
| Migration object inventory baseline "after PR #143, `0000`–`0027`" (`docs/database/migration-object-inventory.md`) | Chain now ends at `0030`; `0028`–`0030` are absent from that inventory |
| "`db/schema.sql` is a partial/legacy snapshot (34 table definitions)" | Confirmed, and stricter: 34 tables / 90 indexes, a strict subset of the chain |

These are recorded in the documentation register with their disposition; nothing is rewritten in Phase 0.
