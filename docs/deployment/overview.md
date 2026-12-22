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

## Deployment topology: one app, one Vercel project (decided 2026-12-22)

- **Status:** Decided by the owner on 2026-12-22. Not yet switched over: the app in `src/` is still
  what the single project builds today.

The workspace ships as **one app in one Vercel project**. The seven directories under `apps/` are the
source of that one product; they are not seven deployables. The rule a future change follows is in
the `devops-vercel` skill; this section owns the decision and its reasons.

### Why seven separate deployments was rejected

- **The session does not share across origins.** Seven projects mean seven origins, and a Firebase
  session established on one does not authenticate on another. The alternative is either seven
  sign-ins or real SSO work that nobody has scoped or costed.
- **The shell would have to be kept identical in seven places.** Navigation, layout and the style
  layer are the same for every app. Keeping seven copies in step is precisely what kept breaking.
- **Seven of everything else.** Seven environment sets, seven project configurations, seven
  accessibility targets, seven baseline sets, each drifting on its own schedule.
- **The deployment quota.** Every push spends one deployment slot per connected project. Seven extra
  projects turn one push into eight slots, out of a Hobby account's hundred per rolling day.

### Project shape

Concretely, for the app in `apps/crm-sales`:

| Setting | Value |
| --- | --- |
| Root Directory | `apps/crm-sales` |
| Include files outside the Root Directory in the Build Step | on - the lockfile and the workspace are at the repository root |
| Install Command | `cd ../.. && pnpm install --frozen-lockfile --filter @aqar/crm-sales...` |
| Build Command | `cd ../.. && pnpm --filter @aqar/crm-sales build` |
| Output | the default `.next` |
| Environment variables | once, at project level |

The install and build commands execute from the monorepo root. The `...` install filter includes the selected app and its workspace dependencies; this follows Vercel's [filtered installs guidance](https://vercel.com/docs/monorepos#filtered-installs). The build filter is the exact `name` in that app's `package.json`, and the app builds with its own `next build`.
Do not set `outputDirectory` to `dist`: that is the old Vite client's output, and `vercel.json`
still describes the pre-switchover shape. Vercel's [Root Directory build guidance](https://vercel.com/docs/builds/configure-a-build#root-directory)
and [static configuration reference](https://vercel.com/docs/project-configuration/vercel-json)
place project configuration at the project root, so the app-root configuration must carry the
required `buildCommand`, `outputDirectory` (or framework default), `rewrites`, `headers` and `crons`.

Environment variables are set once, at project level. One project serves both the app and the
`api/` functions, so public values and server-only values live in the same place; only
`NEXT_PUBLIC_*` is compiled into the browser bundle. A value copied by hand into a second project
is the drift this shape exists to remove.

### Quota discipline

Hobby allows 100 deployments per 86400 seconds; Pro allows 6000 per 86400 seconds. These are Vercel's published daily deployment limits, checked 2026-12-22 ([Vercel Limits](https://vercel.com/docs/limits)). The 86400-second duration is the enforced window, not a calendar-day reset. The rules that follow:

- Production deployments come from `main` only. `vercel.json` already carries
  `git.deploymentEnabled` with `"*": false, "main": true`, which is this rule in configuration.
- Preview deployments stay off for branches. A preview is worth a slot only when it is the thing
  being reviewed, and CI already builds and verifies the change.
- A push that touches no code uses an Ignored Build Step to avoid running the build for identical
  input. Important: Vercel documents that deployments canceled by the Ignored Build Step still count
  toward deployment and concurrent-build limits; this suppresses build work, not the deployment
  quota charge ([Monorepos](https://vercel.com/docs/monorepos)). Do not describe it as a quota-free skip.
- The seven are never connected as separate projects: each connected project spends a slot on every
  push.

### The switchover, in order

1. The old app stays live in `src/`. Nothing is removed first.
2. The new app is built in its own directory until it covers every screen.
3. The full gate is green on the exact commit.
4. Change the Root Directory setting to that app's directory. The domain does not change; it is the
   same project.
5. Verify on the domain, not on a preview URL.
6. Delete `src/` in a commit that names what it removed and why.

**Rollback** is a Vercel instant rollback to the previous production deployment, or reverting the
Root Directory setting. The deleted code stays in history, so nothing is unrecoverable.

### Division of responsibility

CI is the gate and already builds everything: install, type checks, the migration replay, the
database suites, the production build. Vercel builds and deploys. No preview deployment exists to
verify what CI already verified, and no CI step deploys what Vercel is about to build.

### What the tree still contradicts

`vercel.json` is the pre-switchover configuration: `buildCommand` is `pnpm run build`,
`outputDirectory` is `dist`, and the `rewrites`, `headers` and `crons` the app needs are declared
there. With a Root Directory set, Vercel reads `vercel.json` from that directory, so the switchover
commit has to carry every block into `apps/crm-sales/vercel.json`: filtered monorepo-root `buildCommand` (`cd ../.. && pnpm --filter @aqar/crm-sales build`), `outputDirectory` set to `.next` (never legacy Vite `dist`), and the existing `rewrites`, `headers` and `crons`, or
the deployment loses its schedules and its `/api` routing. Moving them is part of the switchover,
not a later cleanup.

### One trap worth writing down

A squash-merged branch head is never an ancestor of `main`, so `git branch --contains`, an "is this
branch merged" check, and a search for the commit message under its original SHA all report "not
merged" about work that is on `main`. Read the pull request's `merge_commit_sha` instead.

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
same feed route every fifteen minutes. The feed's retry arithmetic is in [channel-sync.md](../modules/channel-sync.md).

## Containers

No `Dockerfile` or Compose file is provided, deliberately. The deployed shape is Vercel-native: a static Vite client, serverless functions under `api/`, and Express as an optional Node host for local development or self-hosting. Nothing in the runtime needs a container: there is no long-running worker, no persistent local disk, and `vercel.json` already owns the build, routing, crons and schedules. Revisit this only when a self-hosted Express deployment or an OCI artifact becomes an actual requirement, and then follow the pinned-runtime, non-root, read-only, health-checked image rules.

## Health Checks & Monitoring

- `GET /api/health`: a static body from `api/health.ts`, served by both adapters.
- `GET /api/ready`: a bounded dependency check that says which dependency answered, served by the
  Express adapter.
- `GET /api/metrics`: Prometheus text from the Express adapter. `pnpm run alerts:check` evaluates
  `ops/alerts.json` against it.
- [Observability](./observability.md) covers the metrics, readiness and alerting rules.
