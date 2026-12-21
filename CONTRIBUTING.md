# Contributing

AqarCode CRM is a bilingual CRM for real-estate businesses (Arabic RTL by default, English LTR): a
React 19 + Vite client, an Express and Vercel API layer, and PostgreSQL reached only from the server.

Read [AGENTS.md](AGENTS.md) before your first change. It holds the invariants every change has to keep
and the routing to this repository's agent skills, and it applies to people as much as to agents.
[docs/architecture/overview.md](docs/architecture/overview.md) explains how the client, the two runtime
adapters and the shared handlers fit together.

## Requirements

- Node.js 20 or newer with pnpm. CI pins pnpm 12.23.0 and installs from the committed `pnpm-lock.yaml`.
- A PostgreSQL database you can write to. Production runs Neon; any PostgreSQL 16 server works locally.
- A Firebase project with Authentication enabled, for sign-in.

## Local setup

```bash
pnpm install --frozen-lockfile     # what CI does
# or, with npm:
npm install --legacy-peer-deps     # required by a peer range between esbuild and vite

cp .env.example .env               # Firebase web config, DATABASE_URL, FIREBASE_API_KEY
pnpm run db:migrate                # apply db/migrations to DATABASE_URL
pnpm run dev                      # Express + Vite on http://127.0.0.1:3000
```

`.env.example` documents every variable and says which are optional. Two rules: server-only values
(`DATABASE_URL`, `FIREBASE_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`,
`ASSISTANT_ENCRYPTION_KEY`, `CRON_SECRET`, the S3 keys) never take a `VITE_` prefix, because that
prefix ships the value to the browser; and `.env` is never committed.

`scripts/rig-up.sh` brings up a disposable stack instead of pointing at a hosted database: PostgreSQL
on port 55432, the schema and every migration, the Firebase auth emulator, one verified user, a seeded
workspace, and the app on port 3000. It prints the sign-in details when it finishes, and `--reset`
wipes the database first. [docs/dev-rig.md](docs/dev-rig.md) explains each piece and what the rig is
for.

## Commands

These are the scripts in `package.json`, run as `npm run <name>` or `pnpm run <name>`.

| Script | What it does |
|---|---|
| `dev` | Express + Vite dev server on port 3000 |
| `build` | Style-layer check, Vite production build, generated SEO files, asset verification |
| `start` | Express server in production mode |
| `preview` | Vite preview of a built client |
| `clean` | Remove `dist` and `server.js` |
| `lint` | ESLint over `firestore.rules`, no warnings allowed |
| `typecheck` | `tsc --noEmit` for the client |
| `typecheck:server` | `tsc -p tsconfig.server.json --noEmit` for the server and `api/` |
| `test` | Vitest, every suite |
| `test:postgres` | The tenant-boundary suite, against `TENANT_BOUNDARY_TEST_DATABASE_URL` |
| `test:e2e` | One journey through the real UI, asserted against PostgreSQL (`e2e/journey.mjs`) |
| `audit:a11y` | Route-by-route axe, keyboard and responsive audit of the running app |
| `check:style` | Style-layer guard: no literal values or inline styling outside the token layer |
| `check:docs` | Every relative Markdown link resolves, and no Markdown file is empty |
| `check:db-schema` | Compare the interfaces in `src/types/crm.ts` with the live columns (needs `DATABASE_URL`) |
| `db:migrate:dry` | List pending migrations, read only |
| `db:migrate` | Apply pending migrations |
| `db:apply` | Apply `db/schema.sql`, the idempotent base-schema bootstrap |
| `db:drill` | Dump a database, restore it into a scratch server, compare (`--source` and `--target`) |
| `contract:api` | Regenerate `docs/api-contract.md` and the OpenAPI document from the handlers |
| `contract:verify` | Assert the running app matches the contract (needs the rig) |
| `alerts:check` | Evaluate `ops/alerts.json` against the app's metrics; a non-zero exit is the page |
| `audit:tenant-integrity` | Read-only audit of declared foreign keys and tenant boundaries (needs `DATABASE_URL`) |
| `audit:deps` | `pnpm audit --audit-level=high` over the resolved lockfile plus an isolated URL-tarball regression probe; high or critical advisories fail the run |

## Migrations

Migrations live in `db/migrations`, one `NNNN_name.sql` and one `NNNN_name.down.sql` each, applied in
filename order and recorded in `crm.schema_migrations`. The tool applies up files only; a down file is
for a deliberate rollback, never part of an apply. The chain currently runs `0000` to `0036`, 37
migrations.

- `db/schema.sql` is a partial snapshot, not the schema. Read the migrations, or the live catalog, when
  you need to know what a table is.
- To change the schema, add the next number with both files. Do not edit a migration that has been
  applied anywhere; add a new one.
- Rehearse before you apply: `npm run db:migrate:dry` to list, then `npm run db:migrate` against a
  disposable database, then replay the whole chain from empty. CI does exactly this on a
  `postgres:16-alpine` service.
- A constraint added to a table that already holds rows follows the pattern of `0025` to `0030`: add it
  `NOT VALID`, prove the historical rows satisfy it with `npm run audit:tenant-integrity` (read only),
  then validate it in a later migration.
- Destructive work needs explicit approval before it runs: dropping or rewriting a column or table, a
  down migration outside a disposable database, a data repair, a bulk delete, or a restore over live
  data.

## Rules a change must not break

These are the invariants from [AGENTS.md](AGENTS.md), and they are the ones review will ask about.

- The workspace comes from the verified Firebase identity on the server. Never trust a workspace or
  owner value supplied by the client.
- Validate every related record inside the same workspace. Filtering in the UI is not authorization.
- Generic writes preserve immutable ownership and use tenant-qualified upserts.
- A relationship that can cross tenants uses the composite key pattern: `unique (workspace_id, id)` on
  the parent, then `foreign key (workspace_id, <column>)`. A foreign key to `id` alone can join two
  tenants. Twenty-one composite keys exist today; a new relationship follows the same route.
- State transitions are conditional and concurrency-safe, and they are tested at the database boundary.
- No new product entity or table before its domain ownership, lifecycle, authorization and migration
  have been reviewed.
- Current and proposed behaviour stay distinct in code and in docs. Arabic RTL and English LTR,
  responsive layout, accessibility and the design-system conventions all hold for both directions.
- Never claim a check passed unless it ran on the exact commit, and never validate against production
  data or production credentials.

## Tests and checks

Run the narrowest check that proves your change, then the set CI will run.

- Unit and contract tests: `npm run test`. Database suites skip themselves when no test database is
  configured, which is why CI runs `scripts/assert-db-suites.mjs` afterwards: a skipped suite must not
  read as a pass.
- Tenant boundary: `npm run test:postgres` against a separate database named by
  `TENANT_BOUNDARY_TEST_DATABASE_URL`.
- Types and rules: `npm run typecheck` and `npm run typecheck:server` (the client check excludes
  `api/`, so the server needs its own) and `npm run lint`.
- Style and docs: `npm run check:style` and `npm run check:docs`. Both run in CI, and the style check
  also runs inside `npm run build`.
- Database: `npm run check:db-schema` and `npm run audit:tenant-integrity` with `DATABASE_URL` set.
- Browser: `npm run test:e2e` and `npm run audit:a11y` need `scripts/rig-up.sh` running, and the audit
  needs Chrome. The audit rewrites `docs/a11y-audit.md`, `docs/a11y-audit.json` and the screenshots
  under `docs/a11y/screens`; commit those only when you mean to.
- The API contract: after changing a handler's inputs or statuses, run `npm run contract:api` and
  commit the regenerated documents, then `npm run contract:verify` against the rig.

`.github/workflows/ci.yml` is the list of record for a pull request: install, both type checks, rules
lint, a migration dry-run that must write nothing, the full chain applied to a throwaway
`postgres:16-alpine`, the tenant integrity audit, the tenant-boundary suite, a tooltip regression, the
Vitest run, the assertion that the database suites actually ran, the style check and the build.

## Pull requests

- One independently reviewable behaviour change per pull request. Keep unrelated refactors out.
- Fill in the template. It asks for the summary, scope and risk, the project areas the change touches,
  migration and rollback impact, the exact commands you ran with their results and the commit they ran
  against, and evidence for UI changes including RTL and LTR screenshots.
- Title the pull request in Conventional Commit form, `feat(scope):`, `fix(scope):`, `docs(scope):`,
  `chore(scope):`. The labeler reads the type from that prefix, adds `area:*` labels from the changed
  paths and sets a `size:*` label from the diff. The taxonomy is in
  [docs/agents/pr-labels.md](docs/agents/pr-labels.md) and the names come from
  [`.github/labels.json`](.github/labels.json). Labels are added, never removed, so a label you set by
  hand survives.
- Link the issue the change delivers. The conventions are in
  [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).
- Answer review comments with the change and how it was verified. Resolve a thread only when the
  finding is fixed or a written reason shows it does not apply.
- Merge only when the task you were given authorizes it, the exact head commit is green, and the
  required review is in. Verify the head SHA rather than assuming the last run belongs to it.

Commit messages follow the same Conventional Commit style. Stage explicit paths, check the staged diff
for secrets and generated files, and never force-push or bypass hooks.

## Documentation and skills

- `npm run check:docs` must pass. It fails on an empty Markdown file and on a relative link that does
  not resolve, which is most of what goes wrong in `docs/`.
- The documentation hub is [docs/README.md](docs/README.md). If you add a document, index it there.
- Project skills live in `.agents/skills`, each with an English `SKILL.md` (the entry point) and an
  Arabic `SKILL.ar.md`. Add or rename one through the `skill-maintenance` skill, update
  [docs/agents/skills-catalog.md](docs/agents/skills-catalog.md), and let the skills-index workflow
  regenerate `docs/agents/skills-index.json` and `.md`. `node scripts/generate-skills-index.mjs
  --check` tells you whether they are in step.
- A pull request that changes behaviour should update the document that describes that behaviour, or
  say in the pull request why no document needed to change.

## Security

Never commit credentials, `.env` files, service-account JSON, tokens, customer data or production
research. If you find a vulnerability, report it as [SECURITY.md](SECURITY.md) describes rather than
opening a public issue.
