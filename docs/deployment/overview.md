# Deployment Overview

- **Status:** Implemented
- **Audience:** DevOps, Release Engineers

## Runtime Adapters

1. **Express (`server.ts`):** Serves the built Vite client and mounts the shared API handlers. Start it
   with `pnpm run start` (`NODE_ENV=production tsx server.ts`); it listens on port 3000. In production it
   also applies the per-instance fixed-window limits to `/api/channels/feed` and the SPA fallback, and it
   serves `/api/ready` and `/api/metrics`.
2. **Vercel (`vercel.json`):** Builds the static Vite client (`pnpm run build`, output `dist/`) and routes
   `/api/*` to the serverless functions in `api/`. Only `main` deploys: `git.deploymentEnabled` turns
   every other branch off.

## Workflows (`.github/workflows/`)

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | Every pull request, and pushes to `main` and `security/**` | Installs from `pnpm-lock.yaml`, type-checks the client and the server, lints `firestore.rules`, proves the migration dry-run writes nothing, applies the chain to a `postgres:16-alpine` service, runs the tenant integrity audit and the tenant-boundary suite, runs a tooltip regression and the full Vitest suite, fails when a database suite skipped, checks the style layer, builds |
| `e2e.yml` | Nightly at 02:00 and on demand, not on pull requests | Boots Postgres, the auth emulator and the app, then drives Chrome through `e2e/journey.mjs` |
| `codeql.yml` | Push and pull request to `main`, and weekly | CodeQL analysis of the JavaScript and TypeScript |
| `db-migrations.yml` | Manual dispatch | Dry-run by default; applies pending migrations only when the mode is `apply` and `APPLY` is typed, against the `DATABASE_URL` secret |
| `labels.yml` | Push to `main` that changes `.github/labels.json` or the workflow itself, and manual | Applies the label taxonomy: renames the legacy names in place, then creates or updates the rest. Never deletes a label |
| `pr-labeler.yml` | Pull request | Adds `type:*` from the title's conventional-commit prefix, `area:*` from the changed paths and `size:*` from the diff. See [pr-labels](../agents/pr-labels.md) |
| `skills-index.yml` | Push to `main` that changes a skill, the catalog or the generator, and manual | Regenerates `docs/agents/skills-index.json` and `.md` and commits them as `github-actions[bot]` when they differ |
| `release.yml` | Manual dispatch with a version | Requires a green CI run on the exact `main` commit, tags it and drafts a GitHub release |

## Scheduled work

`vercel.json` holds the schedules that keep the app moving: `/api/cron/social` daily at 16:00,
`/api/channels/feed` daily at 03:15 as the floor, and the `channel-sync-retry` schedule that calls the
same feed route every fifteen minutes. The feed's retry arithmetic is in [channel-sync.md](../architecture/channel-sync.md).

## Containers

No `Dockerfile` or Compose file is provided, deliberately. The deployed shape is Vercel-native: a static Vite client, serverless functions under `api/`, and Express as an optional Node host for local development or self-hosting. Nothing in the runtime needs a container: there is no long-running worker, no persistent local disk, and `vercel.json` already owns the build, routing, crons and schedules. Revisit this only when a self-hosted Express deployment or an OCI artifact becomes an actual requirement, and then follow the pinned-runtime, non-root, read-only, health-checked image rules.

## Health Checks & Monitoring

- `GET /api/health`: a static body from `api/health.ts`, served by both adapters.
- `GET /api/ready`: a bounded dependency check that says which dependency answered, served by the
  Express adapter.
- `GET /api/metrics`: Prometheus text from the Express adapter. `pnpm run alerts:check` evaluates
  `ops/alerts.json` against it.
- [Observability](../engineering/observability.md) covers the metrics, readiness and alerting rules.
