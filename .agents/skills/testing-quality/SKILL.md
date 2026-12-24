---
name: testing-quality
description: Match the check to the changed layer - the runner the tree carries, the suites that exist, and the evidence a change needs before it is called tested.
---
# Testing and Quality

## Purpose and scope

Owns which check a change needs and how it is run: the runner, the suite, the layer it belongs to, and what counts as evidence. It does not own the database loop (`database-testing`), the review (`code-review`), or the pipeline that runs it (`devops-vercel`).

## When to activate

- Any change that a test should cover, or a change that alters an existing test.
- A new route, screen, handler, job or package.
- A flaky or skipped suite, or a green run that proved less than it appeared to.
- Before reporting a change as tested.

## Required investigation

1. Read `package.json` for the script names, and use them unchanged; the runner is pnpm, pinned as `packageManager`.
2. Find the suite that already covers the layer you changed, and extend it before adding a new file.
3. Read the guard tests for the area; a structural guard often catches what a unit test cannot.
4. Check what the CI workflow runs on this path, so the local check and the gate agree.
5. For a UI change, check which route the browser audit covers and which it does not.

## Engineering principles

**A guard must prove it is watching something.** Every path/glob/source-root scope used by a guard must fail loudly when it matches zero files; report the empty scope by name. Add a test for the empty-scope case. A guard that passes because its input set is empty is a broken guard.

**A test is not trusted until it is proved to fail against the wrong change.** For every test, provide a negative control: feed the test/guard a deliberately invalid fixture or mutation and assert that the actual test path fails, then assert that the valid behavior passes. Do not trust a test merely because the correct code makes it green. For a structural guard, the negative control must exercise the actual predicate/guard path, not a copied approximation.

Match checks to the changed layer. Use the runner the tree carries: pnpm, pinned as `packageManager` in `package.json` with `pnpm-lock.yaml` as the only lockfile since #202 (`87a963a`), running the script names in `package.json` unchanged. Then use Vitest, isolated PostgreSQL integration, Puppeteer E2E, axe accessibility and TypeScript checks. Do not add Playwright without an approved migration. Keep tests and test fixtures under `tests/`, `src/`, `apps/<app>/`, `api/_lib/`, `e2e/`, or an appropriate fixture directory; keep scratch and one-off captures out of the repository root.

Prefer the narrowest meaningful existing check. Use synthetic data and isolated databases. Tenant/security changes need applicable negative PostgreSQL cases; UI changes should cover loading, empty/error states, keyboard, RTL/LTR and responsive behavior. Common commands: `pnpm test`, `pnpm test:postgres`, `pnpm test:e2e`, `pnpm audit:a11y`, `pnpm typecheck`, `pnpm typecheck:server`, `pnpm check:docs`, `pnpm build`. Report exact checks run and blockers; never use production credentials or data.

## Implementation guidelines

### Legacy tenant-boundary cases

For parent/child features, add isolated PostgreSQL regressions that seed a malformed historical child row across workspaces and prove it is neither returned, processed, counted, nor reassigned. Cover joins and conflict-upserts as well as simple reads. Test the parent scope, child scope and workspace equality independently; do not rely only on constraints that may be staged or `NOT VALID`.

### Retry/upsert regression cases

Use isolated PostgreSQL tests for (1) an owned evaluation/job parent with a legacy child result from another workspace, and (2) a uniqueness conflict against a foreign-owned row. Assert the retry neither reveals nor reuses foreign data, performs no provider/model call when blocked, and does not count or overwrite the foreign row. Also cover a same-workspace child that points to a foreign parent record.

### Database work

For anything touching schema, SQL, migrations or a data-access path, load `database-testing` and follow its loop: a disposable PostgreSQL, a migration replay from empty, negative tenant cases, and `node scripts/assert-db-suites.mjs <vitest-report>` so a green run whose database suites skipped is treated as a failure. `pnpm test:postgres` runs the tenant-boundary suite against its own database.

### Workspace verification (current)

The workspace and seven `apps/` directories exist. Those directories are ownership boundaries, not seven deployable applications: there is one deployable app and one Vercel project. Five of the seven declare a `test` script and so carry their own Vitest project (`commercial-hub`, `crm-sales`, `growth-operations`, `market-research`, `venture-studio`), while `delivery-success` and `solution-studio` declare none; CI runs each existing app test script with `pnpm --filter "./apps/*" --if-present run test`, so a directory with no test project is skipped rather than failed. Do not infer a separate deployment or production build from a directory or test project.

- **Install is the first gate.** `pnpm install --frozen-lockfile` on a clean checkout. A lockfile that had to be rewritten to install is a failed gate, not a fix.
- **Run the ownership slice that changed.** Use `pnpm --filter <app> test` only where that directory declares a test script, plus the shared package's own tests. A shared-package change runs the dependent test projects. Production build verification follows what production actually builds. Until the Root Directory switchover the
deployed client is still the root Vite build, so `pnpm run build` is required for any change that can reach it, and a
change inside `apps/crm-sales` additionally requires `pnpm --filter @aqar/crm-sales build`, because that app does not
enter the root build. After the switchover the filtered app build is the production build. Do not create a seven-app
build or deployment matrix either way.
- **One deployable app proves the production build.** The seven directories do not each need a deployable build. A route that only works in dev, or a build that needs an unstated environment variable, is not migrated.
- **The parity suite is per route, not per app.** For each moved route: the same API calls with the same payloads, the same authorization outcome, the same error, empty and loading states, the same accessibility result, the same locale and direction, and the same SEO metadata. A route counts as migrated when its parity record passes, not when the file exists.
- **Server and client are tested where they run.** Client components in unit tests; server components, route handlers and server actions through contract or E2E tests, because shallow-rendering them proves nothing about production.
- **Package boundaries are checked, not assumed.** A check that fails on a cross-app import, a deep import into another package's internals, or a dependency cycle belongs in CI next to typecheck.
- **Accessibility and SEO per owned route.** axe on the routes that exist, and a metadata check that every public route ships a title, description and canonical URL in both languages; do not equate route ownership with a separate Vercel project.
- **One isolated database per run, still.** Seven apps do not mean seven test databases; the database suites stay central and keep the anti-skip gate.

### App Router test layout (current)

Where a test lives follows what it tests, and the layout below keeps the central suites central. It is current: the apps exist, and an app that has tests carries its own Vitest project.

| What | Where | Runs as |
|---|---|---|
| Client component or hook | Colocated beside it, `*.test.tsx` | The app's unit project |
| Route-level rendering, loading and error states | Colocated in the app, `apps/<app>/app/**/*.test.tsx` | The app's unit project, with the central API stubbed at the contract boundary |
| A journey through the app | `apps/<app>/e2e/`, where the app has one | That app's E2E job only |
| Shared package behaviour | `packages/<name>/src/**/*.test.ts` | The package's own project |
| Cross-cutting repository guards (counts, style layer, static a11y, suite anti-skip) | `tests/` today, unchanged | The root project |
| Handlers, SQL and tenant isolation | `api/_lib/*.test.ts`, `*.integration.test.ts`, `tests/integration/` | Central, unchanged |

- **One Vitest project per app and per package.** `pnpm --filter <app> test` runs that project and nothing else, so a broken app cannot hide behind a green global run, and a green app cannot be blamed for another's failure. The two apps with no test project yet (`delivery-success`, `solution-studio`) are skipped by `--if-present`: the first test in one of them brings the project with it.
- **Server components are not shallow-rendered.** They are covered through the route with a contract test against the real handler shape, or with E2E. A snapshot of a server component tests a render that never happens in production.
- **Stub the contract, not the database.** An app test stubs the API client at the published contract boundary. Only the central integration suites touch a database.
- **The database suites do not multiply.** Seven apps do not mean seven PostgreSQL services; `assert-db-suites.mjs` and the tenant-boundary suite stay exactly where they are.
- **A moved route keeps its test.** The parity test for a route is written against the new app before the old route is removed, and it asserts the same API calls, authorization outcome, states, locale and metadata.

## Anti-patterns

- A check chosen because it is cheap rather than because it covers the change.
- A new test file where the existing suite already had the case.
- A skipped suite reported as a pass.
- A local run described as CI evidence.
- A mock that stubs the very boundary the change is about.
- A test that asserts an implementation detail and breaks on the next refactor without a behaviour change.
- Scratch files or one-off captures committed beside the test.

## Security considerations

- Test data is synthetic: no customer row, export or real contact detail in a fixture.
- A test that needs a database uses a disposable one, never production and never a shared staging instance.
- A secret in a test is a secret in the repository; the suite reads it from the environment or does not need it.
- A failure message prints the assertion, not the record.

## Testing and validation

- For every new or changed guard, prove both directions: a valid fixture passes and a deliberately wrong fixture fails through the real guard. Prove every configured scope has at least one matched file; empty scopes fail by name.
- Run the narrowest meaningful check first, then the broader suite the change can affect.
- Record the command and its result, and say which checks were not run.
- A green run is evidence only for the commit it ran on.
- For a UI change, state which routes and which directions were actually exercised.

## Definition of done

- The check matches the layer that changed, and it ran on the commit being reported.
- The negative or edge case the change makes possible has a test, or the report says why not.
- No suite was skipped silently, and the report names any that were.
- The commands and their results are in the report, with what remains unverified.
- Nothing was claimed as tested that was only inspected.

## Related skills

`database-testing` for the database loop, `code-review` for the diff, `devops-vercel` for the pipeline, `web-design-guidelines` for what a browser pass covers, `frontend-product-flow-architect` for the journey a route belongs to.
