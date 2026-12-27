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

## What runs today (2026-12-27)

This section describes the running deployment. The one after it is the decision of 2026-12-22 (D-009), which the running deployment does not follow: there is one Vercel project per application. The running shape is kept until the owner says otherwise ([D-017](../decisions/decision-log.md), proposed).

| Vercel project | Serves | Root Directory |
| --- | --- | --- |
| `aqar-crm-eg`, `aqar-commercial-hub`, `aqar-delivery-success`, `aqar-growth-operations`, `aqar-market-research`, `aqar-solution-studio`, `aqar-venture-studio` | one application each; the hosts are listed once, in `packages/ui/src/shell/apps.ts` | `apps/<name>` |
| `aqar-api` | the functions in `api/` | the repository root |

- **Deploying.** A push to `main` builds every connected project. There are no preview deployments, on purpose: `git.deploymentEnabled` turns every other branch off, because CI already builds the change and the free plan allows 100 deployments a day for all projects together. When that limit is reached Vercel refuses the build and the site keeps serving the previous commit, so a green merge is not proof that the site moved. `/health` is.
- **Reaching the API.** The browser calls `NEXT_PUBLIC_API_BASE_URL`, which is compiled into each application. The API answers only the origins listed in `CORS_ALLOWED_ORIGINS` on the API project, comma-separated and matched exactly. A new application host has to be added there, or the application deploys and cannot read one row.
- **Signing in.** Firebase keeps the session in the browser for one origin, and requests carry a bearer token, not a cookie. A person signs in once per application. Each host has to be an authorized domain in the Firebase project.
- **Browser headers.** Every application refuses to be framed by another site and sends the other headers set in its `next.config.ts`; `tests/security-headers.test.ts` holds all seven and the legacy client to the same list.
- **CI runs everything on every pull request.** `ci.yml` is deliberately not split by path. A change in `packages/` or `api/` reaches every application, and a required check that is skipped by a path filter never reports, which blocks the merge. Only the browser audits filter by path.

### What is watched

`smoke-deployed.yml` asks every host four questions each six hours: does `/health` name the application that should be there, does the sign-in page render, does the API accept that origin, and does it refuse a caller with no token. A failed run is the alert. Run it by hand after a deployment, with the full commit sha, to prove which commit is live:

```
node scripts/smoke-deployed.mjs --commit=<sha>
```

It signs nobody in, so it does not notice a problem that only appears behind the session. The error rate and latency rules in `ops/alerts.json` read `/api/metrics`, which only the Express adapter serves; on Vercel the function logs are the place to look.

### Rolling back

1. **The application.** In Vercel, open the project, Deployments, and promote the last good deployment. It is immediate and needs no build, so it also works when the daily limit is used up. Then revert the commit on `main`, or the next push brings the fault back.
2. **The API** is its own project, `aqar-api`. Roll it back separately. An older API may not know an action a newer application calls, so go back to one commit on both.
3. **The database** is not rolled back with the code. Migrations are written so that the previous code still runs after them, and leaving one in place is the normal answer. If it has to go, each file has a `.down.sql` beside it. Read what it drops first: a down that removes a table removes its rows. Take a Neon snapshot before running it, then run it by hand, because `db-migrations.yml` only goes forward. [backup-restore.md](../database/backup-restore.md) covers restoring a snapshot.

These steps have not been rehearsed on production.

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
required `buildCommand`, `outputDirectory` (or framework default), `rewrites`, `headers`, `crons`, `schedules` and `git.deploymentEnabled`.

Environment variables are set once, at project level: public values and server-only values live in the same
place, and only `NEXT_PUBLIC_*` is compiled into the browser bundle. A value copied by hand into a second project
is the drift this shape exists to remove.

**The API functions are not inside the selected app yet.** Every handler the product uses today lives in the
repository-root `api/` directory - `api/v1`, `api/cron`, `api/channels`, `api/webhooks`, `api/db`, `api/social`,
`api/sheets`, `api/email`, `api/health.ts` and the shared `api/_lib` - and `apps/crm-sales` has no `api/` or
`app/api/` directory. Vercel builds the functions inside the configured Root Directory, so pointing Root Directory
at `apps/crm-sales` today would build the app without them.

Making them available under the project root is a **prerequisite of the switchover, not a consequence of it**:
either move the handlers into `apps/crm-sales` (as `app/api` route handlers or an `api/` directory), or keep them at
the root and confirm Vercel serves them for this project. Before the production Root Directory changes, prove on a
preview that every existing API route answers, that both cron targets (`/api/cron/social`, `/api/channels/feed`)
resolve, and that the `channel-sync-retry` schedule fires. Until that is proved this document says the project
*will* serve the app and the API; it does not serve both today.

### Quota discipline

Hobby allows 100 deployments per 86400 seconds; Pro allows 6000 per 86400 seconds. These are Vercel's published daily deployment limits, checked 2026-12-22 ([Vercel Limits](https://vercel.com/docs/limits)). The 86400-second duration is the enforced window, not a calendar-day reset. The rules that follow:

- Production deployments come from `main` only. `vercel.json` already carries
  `git.deploymentEnabled` with `"**": false, "main": true`, which is this rule in configuration, and so
  does every `apps/*/vercel.json`, because a project reads the file in its own Root Directory. The
  pattern is `**` and not `*`: Vercel matches with minimatch, where `*` stops at a slash and lets a
  branch named `feat/x` through.
- Preview deployments stay off for branches. A preview is worth a slot only when it is the thing
  being reviewed, and CI already builds and verifies the change.
- A push that touches no code uses an Ignored Build Step to avoid running the build for identical
  input. Important: Vercel documents that deployments canceled by the Ignored Build Step still count
  toward deployment and concurrent-build limits; this suppresses build work, not the deployment
  quota charge ([Monorepos](https://vercel.com/docs/monorepos)). Do not describe it as a quota-free skip.
- The seven are never connected as separate projects: each connected project spends a slot on every
  push.

### Environment variables, one project

One project means one environment set, not seven. `.env.example` is the inventory of names; this is the classification and the rules that go with it.

| Kind | Examples today | Where it is set |
| --- | --- | --- |
| Public client configuration | `VITE_FIREBASE_*` for the legacy Vite client, and `NEXT_PUBLIC_FIREBASE_*` for the extracted Next.js applications, which already read them and are already listed in `.env.example`; the rest of the `NEXT_PUBLIC_*` names arrive with the cutover | The one project, compiled into the browser bundle |
| Address and callback | `APP_URL`, the auth callback, the API base URL | The one project, different per environment |
| Server-only credentials | `DATABASE_URL`, `FIREBASE_API_KEY`, `ASSISTANT_ENCRYPTION_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY` | The same project, because the same project serves the `api/` functions |

- **Public means public.** A browser-prefixed value is compiled into the bundle, so treat every one as published. The `VITE_` to `NEXT_PUBLIC_` rename is a rename, not a change of exposure.
- **Per-environment values are per environment.** `APP_URL`, the auth callback and the API base URL differ between production and any preview. A preview deployment that points at the production API is a preview that writes production data.
- **One documented matrix, one owner per row.** A variable that exists in the dashboard but not in the inventory is undocumented configuration, and it will be the one that breaks a rollout.
- **`ASSISTANT_ENCRYPTION_KEY` stays stable across deploys** and is not rotated casually: it seals provider keys at rest, so rotating it makes the stored keys unreadable by design.
- **A secret is server-only, not merely project-level.** The project holds it because the project is the API; it must never reach a `NEXT_PUBLIC_*` name, a client import or a build argument.

### The switchover, in order

1. The old app stays live in `src/`. Nothing is removed first.
2. The new app is built in its own directory until it covers every screen.
3. The full gate is green on the exact commit.
4. **Prove the API and schedule on one throwaway Preview deployment before the production cutover.** Enable Preview for the cutover branch for this check only, with Preview-only secrets, test data and isolated downstream effects. On that deployment, make authenticated requests to every existing API route and directly request both legacy Cron Job paths (`/api/cron/social` and `/api/channels/feed`); legacy `crons` run only on Production, so these requests test the handlers, not Vercel's scheduled delivery. For `channel-sync-retry` (the `schedules` entry), open Vercel Dashboard → Observability → Schedules, select Preview and the cutover branch, open that schedule, choose **Run Schedule**, then inspect its execution history. Preview schedules start inactive and require this explicit run. Record the responses and execution result, then disable branch Preview deployments again. This is the one thing CI cannot prove: which functions and schedules the project actually serves.
5. Change the Root Directory setting to that app's directory. The domain does not change; it is the same project.
6. **A production deployment of the verified commit succeeds, and it is the deployment the domain now serves.**
   Changing the setting does not create a deployment, and a deployment started before the change still builds the
   old root Vite app - so a green check here can be the old client. Compare the deployed commit sha with the
   verified one before testing anything on the domain. A green CI check is not a successful deployment either, and
   the Vercel status on a commit can be a quota refusal rather than a build.
7. Verify on the domain: the replacement's routes answer, both cron targets resolve, and `channel-sync-retry` fires
   on the new deployment. This is step 4's proof repeated against production.
8. Delete `src/` in a commit that names what it removed and why.

**Rollback** before step 8 is a Vercel instant rollback to the previous production deployment, or reverting the
Root Directory setting. After step 8 it is only the first of those: once `src/` is gone from `main`, reverting the
setting cannot rebuild the old client from the current commit. The recovery paths then are a prior production
deployment, or restoring the legacy source and its build settings from a known-good revision. The deleted code
stays in history, so neither path needs an emergency, but the setting alone stops being a rollback.

### Division of responsibility

CI is the gate and already builds everything: install, type checks, the migration replay, the
database suites, and the production build. Vercel builds and deploys. Do not create routine branch previews merely to repeat CI. The sole exception is the one-off cutover Preview in step 4, which verifies live API routing and manually invoked Schedule delivery; disable it immediately after recording the evidence. No CI step deploys what Vercel is about to build.

### What the tree still contradicts

`vercel.json` is the pre-switchover configuration: `buildCommand` is `pnpm run build`,
`outputDirectory` is `dist`, and the `rewrites`, `headers`, `crons`, `schedules` and
`git.deploymentEnabled` the app needs are declared there. With a Root Directory set, Vercel reads `vercel.json` from that directory, so the switchover
commit has to carry every block into `apps/crm-sales/vercel.json`: filtered monorepo-root `buildCommand` (`cd ../.. && pnpm --filter @aqar/crm-sales build`), `outputDirectory` set to `.next` (never legacy Vite `dist`), and the existing `rewrites`, `headers`, `crons`, `schedules` and `git.deploymentEnabled`, or the deployment
loses its schedules, its `/api` routing and its deployment gate. Two of those are easy to miss because they do not
look like routing: `schedules` carries the fifteen-minute `channel-sync-retry` invocation of `/api/channels/feed`
(the daily cron is only the floor), and `git.deploymentEnabled` (`"**": false, "main": true`) is what keeps
deployments to `main` alone. Dropping either removes the retry loop or opens every branch to a deployment. Moving them is part of the switchover,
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
| `release.yml` | Manual dispatch with a version | Requires a green CI run on the exact `main` commit, tags it and drafts a GitHub release. `-beta.N` and `-rc.N` tags are marked as pre-releases. See [versioning](../engineering/versioning.md) |
| `smoke-deployed.yml` | Every six hours, and manual | Asks every deployed application whether it serves the right application, renders its sign-in page and reaches its API. Signs nobody in and writes nothing |
| `deploy-changed-apps.yml` | Manual dispatch | Deploys one Vercel project when its Git connection is off. Needs secrets that are not set today |
| `branch-cleanup.yml` | Manual dispatch | Lists branches whose pull request was merged into `main` and that have not moved since, and deletes them when the mode is `delete`. Never touches a protected branch or one an open pull request uses |

## Scheduled work

`vercel.json` holds the schedules that keep the app moving: `/api/cron/social` daily at 16:00,
`/api/channels/feed` daily at 03:15 as the floor, and the `channel-sync-retry` schedule that calls the
same feed route every fifteen minutes. The feed's retry arithmetic is in [channel-sync.md](../modules/channel-sync.md).

## Containers

No `Dockerfile` or Compose file is provided, deliberately. The deployed shape is Vercel-native: a static Vite client, serverless functions under `api/`, and Express as an optional Node host for local development or self-hosting. Nothing in the runtime needs a container: there is no long-running worker, no persistent local disk, and `vercel.json` already owns the build, routing, crons and schedules. Revisit this only when a self-hosted Express deployment or an OCI artifact becomes an actual requirement, and then follow the pinned-runtime, non-root, read-only, health-checked image rules.

## Health Checks & Monitoring

- `GET /health` on every application: the application's name, the commit it was built from and the API it calls.
- `GET /api/health`: a static body from `api/health.ts`, served by both adapters.
- `GET /api/ready`: a bounded dependency check that says which dependency answered, served by the
  Express adapter.
- `GET /api/metrics`: Prometheus text from the Express adapter. `pnpm run alerts:check` evaluates
  `ops/alerts.json` against it.
- [Observability](./observability.md) covers the metrics, readiness and alerting rules.
