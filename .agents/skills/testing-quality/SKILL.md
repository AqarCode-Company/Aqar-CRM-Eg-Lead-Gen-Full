---
name: testing-quality
description: Choose verification using the repository's pnpm workspace scripts and, after #203, per-app parity suites, with Vitest, PostgreSQL integration, Puppeteer, axe and TypeScript tooling.
---
# Testing and Quality
Match checks to the changed layer. Use the runner the tree carries: pnpm, pinned as `packageManager` in `package.json` with `pnpm-lock.yaml` as the only lockfile since #202 (`87a963a`), running the script names in `package.json` unchanged. Then use Vitest, isolated PostgreSQL integration, Puppeteer E2E, axe accessibility and TypeScript checks. Do not add Playwright without an approved migration. Keep tests and test fixtures under `tests/`, `src/`, `api/_lib/`, `e2e/`, or an appropriate fixture directory; keep scratch and one-off captures out of the repository root.

Prefer the narrowest meaningful existing check. Use synthetic data and isolated databases. Tenant/security changes need applicable negative PostgreSQL cases; UI changes should cover loading, empty/error states, keyboard, RTL/LTR and responsive behavior. Common commands: `pnpm test`, `pnpm test:postgres`, `pnpm test:e2e`, `pnpm audit:a11y`, `pnpm typecheck`, `pnpm typecheck:server`, `pnpm check:docs`, `pnpm build`. Report exact checks run and blockers; never use production credentials or data.

For stateful outbound workflows, cover due-list rows that change before claim, lost conditional claims, stale row versions, manual-versus-scheduled races, and provider timeouts with ambiguous outcomes. Verify that a single claim wins, edits/transitions cannot overwrite an active publish, and retries are protected by idempotency or reconciliation. Keep these tests isolated from live providers.


## Legacy tenant-boundary cases
For parent/child features, add isolated PostgreSQL regressions that seed a malformed historical child row across workspaces and prove it is neither returned, processed, counted, nor reassigned. Cover joins and conflict-upserts as well as simple reads. Test the parent scope, child scope and workspace equality independently; do not rely only on constraints that may be staged or `NOT VALID`.


## Retry/upsert regression cases
Use isolated PostgreSQL tests for (1) an owned evaluation/job parent with a legacy child result from another workspace, and (2) a uniqueness conflict against a foreign-owned row. Assert the retry neither reveals nor reuses foreign data, performs no provider/model call when blocked, and does not count or overwrite the foreign row. Also cover a same-workspace child that points to a foreign parent record.

## Database work

For anything touching schema, SQL, migrations or a data-access path, load `database-testing` and follow its loop: a disposable PostgreSQL, a migration replay from empty, negative tenant cases, and `node scripts/assert-db-suites.mjs <vitest-report>` so a green run whose database suites skipped is treated as a failure. `pnpm test:postgres` runs the tenant-boundary suite against its own database.

## Workspace and per-app verification (workspace current, per-app after #203)

The workspace exists since #202; the apps do not. The install and filtered-command rules below are current, and the per-app and parity rules are target until an `apps/<app>` exists.

- **Install is the first gate.** `pnpm install --frozen-lockfile` on a clean checkout. A lockfile that had to be rewritten to install is a failed gate, not a fix.
- **Run the app that changed.** `pnpm --filter <app> test`, `pnpm --filter <app> build`, and the shared package's own tests. A shared-package change runs every dependent app's checks; an app-local change does not rebuild the other six.
- **Every app proves its own production build.** A route that only works in dev, or a build that needs an unstated environment variable, is not migrated.
- **The parity suite is per route, not per app.** For each moved route: the same API calls with the same payloads, the same authorization outcome, the same error, empty and loading states, the same accessibility result, the same locale and direction, and the same SEO metadata. A route counts as migrated when its parity record passes, not when the file exists.
- **Server and client are tested where they run.** Client components in unit tests; server components, route handlers and server actions through contract or E2E tests, because shallow-rendering them proves nothing about production.
- **Package boundaries are checked, not assumed.** A check that fails on a cross-app import, a deep import into another package's internals, or a dependency cycle belongs in CI next to typecheck.
- **Accessibility and SEO per app.** axe on each app's key routes, and a metadata check that every public route ships a title, description and canonical URL in both languages.
- **One isolated database per run, still.** Seven apps do not mean seven test databases; the database suites stay central and keep the anti-skip gate.

## App Router test layout (target, after #203)

Where a test lives follows what it tests, and the layout below keeps the central suites central. It becomes real when the first `apps/<app>/` exists with its own test project; until then the current layout in `tests/`, `api/_lib/` and `e2e/` is the whole truth.

| What | Where | Runs as |
|---|---|---|
| Client component or hook | Colocated beside it, `*.test.tsx` | The app's unit project |
| Route-level rendering, loading and error states | `apps/<app>/tests/routes/` | The app's unit project, with the central API stubbed at the contract boundary |
| A journey through the app | `apps/<app>/e2e/` | That app's E2E job only |
| Shared package behaviour | `packages/<name>/src/**/*.test.ts` | The package's own project |
| Cross-cutting repository guards (counts, style layer, static a11y, suite anti-skip) | `tests/` today, unchanged | The root project |
| Handlers, SQL and tenant isolation | `api/_lib/*.test.ts`, `*.integration.test.ts`, `tests/integration/` | Central, unchanged |

- **One Vitest project per app and per package.** `pnpm --filter <app> test` must run that project and nothing else, so a broken app cannot hide behind a green global run, and a green app cannot be blamed for another's failure.
- **Server components are not shallow-rendered.** They are covered through the route with a contract test against the real handler shape, or with E2E. A snapshot of a server component tests a render that never happens in production.
- **Stub the contract, not the database.** An app test stubs the API client at the published contract boundary. Only the central integration suites touch a database.
- **The database suites do not multiply.** Seven apps do not mean seven PostgreSQL services; `assert-db-suites.mjs` and the tenant-boundary suite stay exactly where they are.
- **A moved route keeps its test.** The parity test for a route is written against the new app before the old route is removed, and it asserts the same API calls, authorization outcome, states, locale and metadata.
