# Contributing to AqarCode CRM

Welcome! **AqarCode CRM** is a bilingual B2B real-estate CRM (**Arabic RTL** by default, **English LTR**): a React 19 + Vite client (with the D-009 Next.js migration in progress), an Express and Vercel API layer, and PostgreSQL reached exclusively from the server.

> [!IMPORTANT]
> Read [AGENTS.md](AGENTS.md) before your first change. It holds the non-negotiable invariants and skill routing that apply to both people and coding agents. See [docs/architecture/overview.md](docs/architecture/overview.md) for how the client, runtime adapters, and shared handlers fit together.

---

## Contents

- [Requirements](#requirements)
- [Local Setup](#local-setup)
- [Commands](#commands)
- [Database Migrations](#database-migrations)
- [Non-Negotiable Rules](#non-negotiable-rules)
- [Tests & Checks](#tests--checks)
- [Pull Requests](#pull-requests)
- [Documentation & Skills](#documentation--skills)
- [Security](#security)

---

## Requirements

- **Node.js** `24.15.x` or `26.x` with **pnpm** (CI pins `pnpm@12.23.0` and installs from committed `pnpm-lock.yaml`).
- **PostgreSQL 16+** database you can write to (Neon in production; local Postgres works for development).
- **Firebase** project with Authentication enabled, for sign-in.

---

## Local Setup

```bash
pnpm install --frozen-lockfile     # only supported clean install

cp .env.example .env               # Firebase web config, DATABASE_URL, FIREBASE_API_KEY
pnpm run db:migrate                # apply db/migrations to DATABASE_URL
pnpm run dev                       # Express + Vite on http://127.0.0.1:3000
```

> [!WARNING]
> Server-only values (`DATABASE_URL`, `FIREBASE_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `ASSISTANT_ENCRYPTION_KEY`, `CRON_SECRET`, S3 keys) must **never** carry a `VITE_` prefix, because that prefix ships them to the browser. Never commit `.env`.

### Disposable Local Dev Rig

`scripts/rig-up.sh` brings up a self-contained disposable stack: PostgreSQL on port `55432`, the schema and every migration, the Firebase auth emulator, one verified user, a seeded workspace, and the app on port `3000`. Use `--reset` to wipe the database first. See [docs/development/dev-rig.md](docs/development/dev-rig.md).

---

## Commands

Run scripts with `pnpm run <name>`.

| Script | What it does |
|---|---|
| `dev` | Express + Vite dev server on port `3000` |
| `build` | Style-layer check, Vite production build, generated SEO files, asset verification |
| `start` | Express server in production mode |
| `preview` | Vite preview of a built client |
| `clean` | Remove `dist` and `server.js` |
| `lint` | ESLint over `firestore.rules`, no warnings allowed |
| `typecheck` | `tsc --noEmit` for the client |
| `typecheck:server` | `tsc -p tsconfig.server.json --noEmit` for the server and `api/` |
| `test` | Vitest, every suite |
| `test:postgres` | Tenant-boundary suite against `TENANT_BOUNDARY_TEST_DATABASE_URL` |
| `test:e2e` | One journey through the real UI, asserted against PostgreSQL (`e2e/journey.mjs`) |
| `audit:a11y` | Route-by-route `axe-core`, keyboard, and responsive audit |
| `check:style` | Style-layer guard: no literal values or inline styling outside the token layer |
| `check:docs` | Every relative Markdown link resolves, and no Markdown file is empty |
| `check:db-schema` | Compare interfaces in `src/types/crm.ts` with live columns (needs `DATABASE_URL`) |
| `db:migrate:dry` | List pending migrations, read only |
| `db:migrate` | Apply pending migrations |
| `db:apply` | Apply `db/schema.sql`, the idempotent base-schema bootstrap |
| `db:drill` | Dump a database, restore it into a scratch server, compare (`--source` and `--target`) |
| `contract:api` | Regenerate `docs/architecture/api-contract.md` and OpenAPI from handlers |
| `contract:verify` | Assert running app matches the contract (needs the rig) |
| `alerts:check` | Evaluate `ops/alerts.json` against the app's metrics |
| `audit:tenant-integrity` | Read-only audit of declared foreign keys and tenant boundaries (needs `DATABASE_URL`) |
| `audit:deps` | `pnpm audit --audit-level=high` plus isolated URL-tarball regression probe |

---

## Database Migrations

Migrations live in `db/migrations` as paired `NNNN_name.sql` and `NNNN_name.down.sql` files, applied in filename order and recorded in `crm.schema_migrations`. The runner applies **up** files only; down files are for deliberate rollback. The chain currently runs `0000` to `0039`, 40 migrations.

- `db/schema.sql` is a **partial snapshot**, not the full schema. Always inspect `db/migrations/` or the live catalog.
- Never edit a migration that has already been applied anywhere — add the next sequential number with both up and down files.
- Rehearse before applying: `pnpm run db:migrate:dry`, then `pnpm run db:migrate` on a disposable database, then replay from empty. CI does this on `postgres:16-alpine`.
- Follow the `0025`–`0030` pattern when constraining tables with existing rows: add `NOT VALID`, verify with `pnpm run audit:tenant-integrity`, then validate in a follow-up migration.

> [!CAUTION]
> Destructive operations require explicit owner approval before running: dropping/rewriting a column or table, running a down migration outside a disposable DB, data repairs, bulk deletes, or restoring over live data.

---

## Non-Negotiable Rules

These mirror [AGENTS.md](AGENTS.md) and are enforced in review:

- **Server-derived identity:** Workspace comes from the verified Firebase token on the server. Never trust client-supplied workspace or owner fields.
- **Same-workspace validation:** Validate every related record inside the same workspace. UI filtering is not authorization.
- **Immutable ownership:** Generic writes preserve immutable ownership and use tenant-qualified upserts.
- **Composite foreign keys:** Cross-entity relationships use `unique (workspace_id, id)` on the parent and `foreign key (workspace_id, <column>)` on the child.
- **Concurrency-safe transitions:** State transitions are conditional and tested at the database boundary.
- **Design before schema:** No new product entity/table before domain ownership, lifecycle, authorization, and migration review.
- **Honest states & bilingual quality:** Keep current and proposed behavior distinct. Preserve Arabic RTL / English LTR, responsive layout, accessibility, and token/primitive conventions.
- **Evidence only:** Never claim a check passed unless it ran on the exact commit. Never validate against production data or credentials.

---

## Tests & Checks

Run the narrowest check that proves your change, then the CI set:

| Layer | Command |
|---|---|
| Unit & contract | `pnpm run test` (CI runs `scripts/assert-db-suites.mjs` so skipped DB suites do not read as passes) |
| Tenant boundary | `pnpm run test:postgres` (requires `TENANT_BOUNDARY_TEST_DATABASE_URL`) |
| Types & rules | `pnpm run typecheck`, `pnpm run typecheck:server`, `pnpm run lint` |
| Style & docs | `pnpm run check:style`, `pnpm run check:docs` |
| Database | `pnpm run check:db-schema`, `pnpm run audit:tenant-integrity` (requires `DATABASE_URL`) |
| Browser | `pnpm run test:e2e`, `pnpm run audit:a11y` (requires `scripts/rig-up.sh` + Chrome) |
| API contract | `pnpm run contract:api` after handler changes, then `pnpm run contract:verify` |

> [!NOTE]
> `pnpm run audit:a11y` rewrites `docs/a11y/a11y-audit.md`, `docs/a11y/a11y-audit.json`, and screenshots under `docs/a11y/screens`. Commit those only when intentionally updating the baseline.

`.github/workflows/ci.yml` is the list of record for every pull request.

---

## Pull Requests

- **Focused scope:** One independently reviewable behavior change per PR; avoid unrelated refactors.
- **Complete template:** Document summary, scope/risk, project areas, migration/rollback impact, exact commands + commit SHA, and RTL/LTR screenshots for UI changes.
- **Conventional Commit titles:** `feat(scope):`, `fix(scope):`, `docs(scope):`, `chore(scope):`. The labeler reads the prefix and paths using [docs/agents/pr-labels.md](docs/agents/pr-labels.md) and [`.github/labels.json`](.github/labels.json).
- **Issue linkage:** Follow [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).
- **Review discipline:** Answer comments with the change and verification. Resolve a thread only when fixed or formally dismissed with evidence.
- **Merge gate:** Merge only when authorized, exact-head CI is green, and required reviews pass.

---

## Documentation & Skills

- `pnpm run check:docs` must pass (fails on empty Markdown files or broken relative links).
- Index any new document in [docs/README.md](docs/README.md).
- Project skills live under `.agents/skills/` with English `SKILL.md` and Arabic `SKILL.ar.md`. Maintain them via `skill-maintenance`, update [docs/agents/skills-catalog.md](docs/agents/skills-catalog.md), and verify with `node scripts/generate-skills-index.mjs --check`.
- Update the matching doc whenever a PR changes behavior (or explain why none needed updating).

---

## Security

Never commit credentials, `.env` files, service-account JSON, tokens, customer data, or production research. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
