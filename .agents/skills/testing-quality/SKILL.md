---
name: testing-quality
description: Choose verification using Aqar CRM Bun, Vitest, PostgreSQL integration, Puppeteer, axe, and TypeScript tooling.
---
# Testing and Quality
Match checks to the changed layer. Use the repository's Bun lockfile and `bun run` scripts, Vitest, isolated PostgreSQL integration, Puppeteer E2E, axe accessibility and TypeScript checks. Do not add Playwright without an approved migration. Keep tests and test fixtures under `tests/`, `src/`, `api/_lib/`, `e2e/`, or an appropriate fixture directory; keep scratch and one-off captures out of the repository root.

Prefer the narrowest meaningful existing check. Use synthetic data and isolated databases. Tenant/security changes need applicable negative PostgreSQL cases; UI changes should cover loading, empty/error states, keyboard, RTL/LTR and responsive behavior. Common commands: `bun run test`, `bun run test:postgres`, `bun run test:e2e`, `bun run audit:a11y`, `bun run typecheck`, `bun run typecheck:server`, `bun run check:docs`, `bun run build`. Report exact checks run and blockers; never use production credentials or data.

For stateful outbound workflows, cover due-list rows that change before claim, lost conditional claims, stale row versions, manual-versus-scheduled races, and provider timeouts with ambiguous outcomes. Verify that a single claim wins, edits/transitions cannot overwrite an active publish, and retries are protected by idempotency or reconciliation. Keep these tests isolated from live providers.


## Legacy tenant-boundary cases
For parent/child features, add isolated PostgreSQL regressions that seed a malformed historical child row across workspaces and prove it is neither returned, processed, counted, nor reassigned. Cover joins and conflict-upserts as well as simple reads. Test the parent scope, child scope and workspace equality independently; do not rely only on constraints that may be staged or `NOT VALID`.


## Retry/upsert regression cases
Use isolated PostgreSQL tests for (1) an owned evaluation/job parent with a legacy child result from another workspace, and (2) a uniqueness conflict against a foreign-owned row. Assert the retry neither reveals nor reuses foreign data, performs no provider/model call when blocked, and does not count or overwrite the foreign row. Also cover a same-workspace child that points to a foreign parent record.

## Database work

For anything touching schema, SQL, migrations or a data-access path, load `database-testing` and follow its loop: a disposable PostgreSQL, a migration replay from empty, negative tenant cases, and `node scripts/assert-db-suites.mjs <vitest-report>` so a green run whose database suites skipped is treated as a failure. `bun run test:postgres` runs the tenant-boundary suite against its own database.
