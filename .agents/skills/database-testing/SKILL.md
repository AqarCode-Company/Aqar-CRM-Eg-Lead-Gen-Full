---
name: database-testing
description: Prove a database change here - the disposable database, the suites that exist, the negative cases, the test data and the command that runs each of them.
---
# Database testing

## Purpose and scope

How a database change is proven here. `testing-quality` owns the toolchain; this skill owns the database loop: the disposable database, the suites, the negative cases and the evidence a change needs before it is called tested.

## When to activate

- A schema, migration, query, constraint or data-access change.
- A handler that writes tenant-owned rows, or a new relationship between them.
- A suite that passes while a database suite skipped.
- A review of any of the above.

Not for: the general test layout and the runner (`testing-quality`), or the migration procedure itself (`database-migrations`).

## Required investigation

1. Read `scripts/rig-up.sh` and the suite list below before writing a new test; the repository already has a place for most of them.
2. Read the migration or handler you are testing, and the constraint that should refuse the bad case.
3. Read `scripts/assert-db-suites.mjs`: a green run whose database suites skipped is a failure, and the report is what it reads.
4. Find the existing negative case for the same class before adding another; extend it when it already covers the boundary.
5. Check whether the test needs a database at all. A guard test that needs none belongs with the guards, not here.

## Engineering principles

A suite that skips itself because `DATABASE_URL` or `TEST_DATABASE_URL` is missing looks exactly like a green run. The repository already refuses that: `scripts/assert-db-suites.mjs` reads the Vitest JSON reports and fails CI when a database suite collected no executed tests. It reads more than one report, because the tenant-boundary suite runs in its own process: it sets `DATABASE_URL` to its own database at import time, so sharing a worker with the suites on the main database would point them at a database it is concurrently reshaping. Any database work that claims a pass has to survive that check.

## Implementation guidelines

### A disposable database

Never point a test at a database that matters. Two supported routes:

| Route | Command | Notes |
| --- | --- | --- |
| Full local rig | `scripts/rig-up.sh` | Fetches a PostgreSQL server from the `embedded-postgres` npm package, applies the schema and the migrations, seeds one workspace, starts the auth emulator and the app. `--reset` wipes it |
| Bare server for a replay | start `embedded-postgres` yourself on a spare port, create a database, then run the migration commands against it | What the Phase 0 discovery and the migration replay use |

The rig refuses a hosted connection string unless forced. Keep that property: a test that can reach production is not a test.

### The suites that exist

| Suite | Path | What it needs |
| --- | --- | --- |
| Tenant boundary | `tests/integration/dbTenantBoundary.postgres.test.ts` | Its own database via `TENANT_BOUNDARY_TEST_DATABASE_URL`, and its own vitest process and report: it rewrites `process.env.DATABASE_URL` at import time and drops and re-adds constraints, so it cannot share a worker. CI creates `security_test` for it |
| Domain integration | 21 `api/_lib/*.integration.test.ts` files | `DATABASE_URL`, gated on `TEST_DATABASE_URL` |
| Unit and contract | 66 `api/_lib/*.test.ts`, `tests/*.test.ts` | Nothing; they must not touch a database |
| Migration dry-run | `scripts/verify-migrations-dry-run.mjs` | A fresh disposable database with no ledger |
| Integrity audit | `scripts/audit-tenant-integrity.mjs` | A migrated database; read-only, aggregate output |
| End to end | `e2e/next/specs/` | The app and a database |

### Commands

```bash
pnpm test                                     # unit, contract and integration
pnpm test:postgres                            # tenant-boundary suite only
pnpm audit:tenant-integrity                   # read-only integrity audit
node scripts/assert-db-suites.mjs /tmp/vitest.json /tmp/vitest-postgres.json   # fail when a database suite skipped
node scripts/verify-migrations-dry-run.mjs    # the dry run writes nothing
pnpm db:migrate                               # apply the chain to the disposable database
```

The runner is pnpm: `packageManager` pins `pnpm@12.23.0` in `package.json`, and `pnpm-lock.yaml` has been the only lockfile since #202 (`87a963a`) removed `bun.lock`. The script names above are the ones in `package.json`, and `workspace-architecture` holds the stack contract.

The CI job in `.github/workflows/ci.yml` runs exactly this sequence against a `postgres:16-alpine` service and a second `security_test` database. Read it before adding a suite: it is the definition of a passing database change.

### Writing a database test

1. **Pick the layer.** Pure logic and SQL-string building: a unit test. A handler that reads or writes: an integration test. A boundary between tenants: the tenant-boundary suite.
2. **Seed through the real path.** Create rows the way the application does (the executor, the handler) so the constraints and the validator are exercised. A raw `insert` bypasses the code under test.
3. **Two workspaces.** Any isolation test needs at least two, or it proves nothing.
4. **Assert the refusal, not just the absence.** A cross-tenant write must fail with the expected error code (`WORKSPACE_CONFLICT`, `INVALID_RELATIONSHIP`, `DEMO_READ_ONLY`, `LIFECYCLE_DELETE_REQUIRES_HANDLER`), not silently do nothing.
5. **Include the malformed historical row.** The tenant suite does this deliberately: a child row that predates the constraint must be neither returned, processed, counted nor reassigned.
6. **Clean up by database, not by deleting rows.** Each suite gets its own database or its own workspace pair; do not leave state that changes another suite's result.
7. **Keep it visible to `assert-db-suites.mjs`** by naming the file `*.integration.test.ts` or `*.postgres.test.ts` and executing at least one test. Both suffixes are database suites to the gate; a third convention would skip silently, which is why `tests/assert-db-suites.test.ts` pins the two that exist.

### Guard tests that need no database

Some rules are cheapest to prove against the fixture or the statement itself, in a unit test that runs everywhere and never skips:

- **The seed list.** `apps/growth-operations/features/crm/seedRegions.test.ts` checks unique ids, the three allowed levels, each parent's level and country, and that every parent appears before its children. The seed runs inside first sign-in, so a broken list is a signup outage, not a data question.
- **The statement's clause.** `api/_lib/channelFeeds.test.ts` fails if `workspace_id` comes back into the feed-night upsert's conflict branch, which is a rule a database test cannot state as precisely.
- **The shape of a generated query.** A guard over the SQL the handler builds catches a column or predicate that should never be there, before anyone writes a row to prove it.

Those examples exist because the failure they prevent is silent: a rejected seed batch and a re-homed row each pass every other test in the suite. The seed case is written up end to end in `docs/database/worked-failures.md`, including why the symptom surfaced in the browser audit instead.

### Test data

- Synthetic only. No production rows, no customer names, phones or emails.
- Workspace ids and record ids are obviously fake (`ws-a`, `ws-b`, or a UUID you generated).
- Fixtures belong under `tests/`, the owning `api/_lib/` module, or a fixture directory — not the repository root.

## Anti-patterns

- Reporting a green run where the database suites skipped.
- A test that passes because it asserted `no rows returned` rather than the refusal.
- Seeding with raw SQL, so the validator under test never ran.
- One workspace only, so "isolation" was never exercised.
- A test that depends on another suite's leftover rows.
- Leaving a `.only` in a suite, which silently reduces the run to one test.
- Testing that a good seed or a good statement works, while nothing fails when the rule it depends on is broken.

## Security considerations

- Test data is synthetic. No customer row, export, phone number or real email enters a fixture, a seed or a snapshot, and a test that needs realistic volume generates it.
- The tests run against a disposable database (`scripts/rig-up.sh`), never against production and never against a shared staging database.
- `TEST_DATABASE_URL` and `DATABASE_URL` are credentials: they belong in the environment, never in a file that travels with the change.
- `scripts/audit-tenant-integrity.mjs` is read-only by construction and refuses a remote host without `sslmode=verify-full`; a test that writes belongs in a test, not in the audit.
- A failure message prints the assertion, not the row: a diff of two customer records in a CI log is a disclosure.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| The suite passed | The command, and the count of executed tests |
| The suite ran | `assert-db-suites.mjs` exit 0 on that report |
| The migration replays | A fresh database, chain applied, second run applied nothing |
| The boundary holds | A negative case that fails for the right reason |
| The audit is clean | The audit's aggregate output |

Use them as the pattern rather than inventing a new shape: cross-workspace read, update, upsert and delete; ownership reassignment through `on conflict`; ID-scoped collections; demo workspace write refusal; inactive or soft-deleted parents as relationship targets; region hierarchy violations; opportunity stage/sector mismatch; campaign targets from another workspace; legacy cross-workspace child rows in social calendars, channel nights and campaign targets.

## Definition of done

The change is proven when the suite ran against a disposable database, the negative case asserts the refusal, and every box below is true.

- [ ] The test seeds through the application path, not a raw insert.
- [ ] Two workspaces where isolation is the subject.
- [ ] The refusal is asserted with its error code.
- [ ] A malformed historical row is covered where a constraint was added later.
- [ ] The file is named so `assert-db-suites.mjs` sees it, and it executes.
- [ ] A rule that lives in a fixture or a generated statement has a guard test that fails when the rule is broken, not only a test that the happy path works.
- [ ] No production data, no real personal data.
- [ ] The command and its result are in the report.

## Related skills

`neon-postgres`, `database-migrations`, `testing-quality`, `tenant-boundaries`.
