# Existing-Behaviour Baseline

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** `package.json` scripts, `.github/workflows/*`, `tests/`, `src/**/*.test.*`, `api/_lib/*.test.*`, `e2e/journey.mjs`, `scripts/`, `docs/development/setup.md`, `docs/e2e.md`, `docs/dev-rig.md`, `docs/deployment/overview.md`.
- **Status:** inventory of the baseline. **Nothing in this phase was executed.** Every number below is a file count, not a result.

## What the repository can verify today

| Gate | Command | What it proves | Where it runs |
|---|---|---|---|
| Type check (client) | `npm run typecheck` (`tsc --noEmit`) | client types | CI |
| Type check (server) | `npm run typecheck:server` | server types | CI |
| Lint | `npm run lint` (`eslint firestore.rules --max-warnings=0`) | Firestore rules only | CI |
| Unit + component tests | `npm run test` (`vitest run`) | 127 test files across 12 areas | CI |
| PostgreSQL integration | `npm run test:postgres` and the suites under `tests/integration` | tenant boundary, tokens, rate limits, social post status, workflows | CI against `postgres:16-alpine` |
| Suite honesty | `node scripts/assert-db-suites.mjs` | a skipped database suite fails the build | CI |
| Migration dry run | `npm run db:migrate:dry` | the chain parses and writes nothing | CI |
| Migration apply | `npm run db:migrate` | the chain applies to a disposable database | CI; production only by manual `db-migrations.yml` with `APPLY` |
| Schema check | `npm run check:db-schema` | the schema matches expectations | CI |
| Migration counts | `npm run check:db-counts` | documents that state the chain's numbers match the tree | CI |
| Tenant integrity audit | `npm run audit:tenant-integrity` | no cross-workspace references | CI |
| Style layer | `npm run check:style` | no style bypasses the token layer | CI |
| Docs links | `npm run check:docs` | no broken relative links, no empty Markdown | CI (gate before push) |
| API contract | `npm run contract:api`, `npm run contract:verify` | the served OpenAPI matches the dispatcher | CI |
| Build | `npm run build` (`check:style` → `vite build` → `generate-public-seo` → `verify-build-assets`) | the client builds and the public assets and SEO files exist | CI |
| E2E journey | `npm run test:e2e` (`node e2e/journey.mjs`) | one real journey through a real browser, Postgres and the auth emulator | nightly + manual, **not** on pull requests |
| Browser accessibility audit | `npm run audit:a11y` | rendered screens against `axe-core`, Arabic RTL and English LTR at two widths | pull requests touching `src/**` or `api/**` |
| Dependency audit | `npm run audit:deps` (`bun audit --audit-level=high`) | high-severity advisories | Bun-specific; see risk R-01 |
| Alerts | `npm run alerts:check` | `ops/alerts.json` evaluates against metrics | manual |
| Backup/restore drill | `npm run db:drill` | restore procedure | manual |

## Test inventory (file counts, not results)

| Area | Test files |
|---|---|
| `api/_lib` | 70 |
| `src/lib` | 17 |
| `tests/` (root: contracts, rules, a11y-static, alerts, crm-core, seeds, counts) | 10 |
| `src/features/competitors/__tests__` | 6 |
| `tests/integration` (PostgreSQL) | 5 |
| `src/features/websites` | 5 |
| `src/components/ui` | 5 |
| `src/services` | 3 |
| `src/firebase` | 3 |
| `src/features/social` | 1 |
| `src/features/assistant` | 1 |
| `src/components/feedback` | 1 |
| **Total** | **127** |

The server side is where the tests are (70 of 127). The client has 41, concentrated in `lib`, `ui`, competitors and websites. Sixteen of the nineteen routes have **no** route-level test of their own.

## E2E baseline

`e2e/journey.mjs` drives one journey: it signs in through the auth emulator, opens `/`, `/companies` and `/prospects`, changes a prospect stage, and reads the row back from PostgreSQL to prove the write landed. That is the whole end-to-end baseline. It does not cover:

- the other sixteen routes,
- company detail or competitor detail deep links,
- browser back/forward,
- Arabic RTL rendering,
- forbidden/unauthorised states,
- any provider integration (no live Meta, Telegram, Resend or S3 call is made).

## Baseline criteria the migration must meet

For a phase to claim parity, all of the following must be true on the exact commit being reported:

1. `pnpm install --frozen-lockfile` succeeds on a clean checkout (phase 1).
2. Type check, lint, unit, component and PostgreSQL integration suites pass, and no suite is skipped.
3. The migration chain applies to a fresh database and `check:db-schema`, `check:db-counts` and the tenant integrity audit pass.
4. Every route in [route-inventory.md](route-inventory.md) resolves at its exact current URL, including `/companies/:id`, `/competitors/:id`, `/websites/pricing` and the four public legal pages.
5. Each migrated screen renders with the same data, empty, loading and error states, in Arabic RTL and English LTR, at 375px and 1440px.
6. The E2E journey passes against the new app, extended to at least one screen per extracted app before that app is declared done.
7. The browser accessibility audit passes on every screen that moved.
8. The API contract still verifies and the 143 actions are unchanged, or a documented, reviewed delta exists.
9. Public URLs registered with Meta, Telegram, Resend and Vercel cron still resolve.
10. `check:docs` passes, and the skills index is regenerated if any skill or catalog changed.

## What cannot be established from the repository

| Question | Why | Where it goes |
|---|---|---|
| Do the suites actually pass at this ref? | nothing was executed in this phase | run in the phase that needs the number |
| What does the deployed app do differently from the repository? | no deployment, environment or console access | phase 8 |
| Which routes are used most? | no telemetry in the repository | product decision, not a migration input |
| Is the accessibility claim in `ACCESSIBILITY.md` true? | the file is an unfilled contribution template | risk R-10 |

## Phase 0 evidence that is deliberately not repeated

The dependency map's findings FE-BE-01…08 remain the record of what is not traced (component caller graph, generic CRUD → SQL, action → handler → SQL, actions without callers, per-action authorization, route vs E2E coverage, direct service bypasses, physical table graph). This baseline does not re-derive them.
