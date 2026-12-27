# Deployment Overview

- **Status:** Implemented
- **Audience:** DevOps, Release Engineers

## Runtime Adapters

1. **Express (`server.ts`):** Mounts the shared API handlers and serves no page. Start it
   with `pnpm run start` (`NODE_ENV=production tsx server.ts`); it listens on port 3000. In production it
   also applies the per-instance fixed-window limits to `/api/channels/feed`, and it
   serves `/api/ready` and `/api/metrics`.
2. **Vercel (`vercel.json`):** Builds nothing. It serves `/api/*` from the functions in `api/`, and redirects
   the page addresses of the removed client to the application that owns each one now. Only `main` deploys, through
   `deploy-changed-apps.yml`.

## What runs today (2026-12-27)

There is one Vercel project per application, and one more for the API. The owner confirmed this shape on 2026-12-27 ([D-017](../decisions/decision-log.md)); it replaces the earlier plan of one project for everything (D-009).

| Vercel project | Serves | Root Directory |
| --- | --- | --- |
| `aqar-crm-eg`, `aqar-commercial-hub`, `aqar-delivery-success`, `aqar-growth-operations`, `aqar-market-research`, `aqar-solution-studio`, `aqar-venture-studio` | one application each; the hosts are listed once, in `packages/ui/src/shell/apps.ts` | `apps/<name>` |
| `aqar-api` | the functions in `api/` | the repository root |

- **Deploying.** On a push to `main`, `deploy-changed-apps.yml` deploys only the projects the change reaches ([Quota discipline](#quota-discipline)). There are no preview deployments, on purpose: `git.deploymentEnabled` is off for every branch, because CI already builds the change and the free plan allows 100 deployments a day for all projects together. When that limit is reached Vercel refuses the build and the site keeps serving the previous commit, so a green merge is not proof that the site moved. `/health` is.
- **Reaching the API.** The browser calls `NEXT_PUBLIC_API_BASE_URL`, which is compiled into each application. The API answers only the origins listed in `CORS_ALLOWED_ORIGINS` on the API project, comma-separated and matched exactly. A new application host has to be added there, or the application deploys and cannot read one row.
- **One address.** People use the CRM & Sales host for everything. It passes each path on to the application that owns it (`apps/crm-sales/zones.ts`), and a page opened on another application's host moves there. An application's scripts are served under `/zones/<app>`. After a new top-level screen, add its first path segment to `zones.ts`; `tests/one-address.test.ts` fails until you do ([D-022](../decisions/decision-log.md)).
- **Signing in.** Firebase keeps the session in the browser for one address, and requests carry a bearer token, not a cookie. With one address, one sign-in opens all seven applications and signing out closes them all. Only that host has to be an authorized domain in the Firebase project.
- **Who may sign in.** `ALLOWED_EMAILS` on the API project lists the addresses the API answers, comma-separated. While it is empty, any verified Google account gets a workspace of its own.
- **Browser headers.** Every application refuses to be framed by another site and sends the other headers set in its `next.config.ts`; `tests/security-headers.test.ts` holds all seven and the API to the same list.
- **CI runs everything on every pull request.** `ci.yml` is deliberately not split by path. A change in `packages/` or `api/` reaches every application, and a required check that is skipped by a path filter never reports, which blocks the merge. Only the browser audits filter by path.

### What is watched

`smoke-deployed.yml` asks every host four questions each six hours: does `/health` name the application that should be there, does the sign-in page render, does the API accept that origin, and does it refuse a caller with no token. A failed run is the alert. Run it by hand after a deployment, with the full commit sha, to prove which commit is live:

```
node scripts/smoke-deployed.mjs --commit=<sha>
```

It also opens every application on the one address and compares their Firebase projects. It signs nobody in, so it does not notice a problem that only appears behind the session. The error rate and latency rules in `ops/alerts.json` read `/api/metrics`, which only the Express adapter serves; on Vercel the function logs are the place to look.

### Rolling back

1. **The application.** In Vercel, open the project, Deployments, and promote the last good deployment. It is immediate and needs no build, so it also works when the daily limit is used up. Then revert the commit on `main`, or the next push brings the fault back.
2. **The API** is its own project, `aqar-api`. Roll it back separately. An older API may not know an action a newer application calls, so go back to one commit on both.
3. **The database** is not rolled back with the code. Migrations are written so that the previous code still runs after them, and leaving one in place is the normal answer. If it has to go, each file has a `.down.sql` beside it. Read what it drops first: a down that removes a table removes its rows. Take a Neon snapshot before running it, then run it by hand with `psql -1 -v ON_ERROR_STOP=1 -f <file>`, because `db-migrations.yml` only goes forward and the file opens no transaction of its own: without `-1` a failure halfway leaves half of it applied. [backup-restore.md](../database/backup-restore.md) covers restoring a snapshot.

These steps have not been rehearsed on production.

## Deployment topology: one project per application

### What it costs, and what keeps it in step

- **The session does not cross origins.** A person signs in once per application. Do not work around it with a token in a link.
- **The shell stays one copy.** Every application takes navigation, layout and styles from `packages/ui` and `packages/design-tokens`. A copy inside an application is how seven sites drift apart.
- **The list of hosts is one map**, `packages/ui/src/shell/apps.ts`. A new application needs a row there, its host in `CORS_ALLOWED_ORIGINS`, and its host as an authorized domain in Firebase.
- **All projects share one daily limit.** A push to `main` that reaches `packages/` or the lockfile can spend eight deployments. Merge related changes together when several are ready.

### Project settings

| Setting | An application | `aqar-api` |
| --- | --- | --- |
| Root Directory | `apps/<name>` | the repository root |
| Files outside the Root Directory | included, because the lockfile and the packages are at the root | not needed |
| Output | `.next`, from the application's own `vercel.json` | `public`, from the root `vercel.json`; there is no build step |
| `crons` and `schedules` | none | declared in the root `vercel.json` |

A project reads the `vercel.json` in its own Root Directory, so the rule that only `main` deploys is written in all eight files.

### Quota discipline

Hobby allows 100 deployments per 86400 seconds and Pro allows 6000 ([Vercel Limits](https://vercel.com/docs/limits), checked 2026-12-22). The window is 86400 seconds, not a calendar day.

- Vercel deploys nothing by itself: `git.deploymentEnabled` is `"**": false, "main": false` in all eight files, and the workflow below deploys `main`. The pattern is `**` and not `*`, because `*` stops at a slash and lets a branch named `feat/x` through.
- Preview deployments stay off for branches. CI already builds the change.
- An Ignored Build Step saves build time, not quota: Vercel counts a cancelled deployment ([Monorepos](https://vercel.com/docs/monorepos)). In the commit statuses of 26 and 27 December 2026, about 80 of the 103 deployments that started were cancelled that way.
- "Skip deployment" does save quota, but it treats a file outside the workspace packages as a change to every project ([Monorepos](https://vercel.com/docs/monorepos)). Here that is `docs/`, `api/`, `e2e/`, `db/` and `.github/`, which most merges touch.

So the decision is made before a deployment exists, in `scripts/deploy-changed.mjs`:

- **What reaches a project.** An application is its own folder, the packages it depends on, and the files the workspace installs from. The API is `api/`, `packages/contracts` and its configuration. Documents, tests, migrations and pipelines reach nothing. `tests/deploy-changed.test.ts` holds the API's list to its imports.
- **Compared with what is deployed.** Each project is compared with the commit it last deployed, so several merges become one deployment and a failed one is tried again.
- **A budget.** A merge deploys at once while the last 24 hours are under 60 deployments. Past that it waits for the run every six hours.

**When it cannot deploy.** The workflow needs the repository secret `VERCEL_TOKEN`, a Vercel access token for the team. Without it, or with an expired one, the run fails and the sites stay as they are. A manual run is a dry run by default: it lists what it would deploy and the deployments used in the last 24 hours, and it may run from a branch. To hand deploying back to Vercel, set `git.deploymentEnabled.main` to `true` in the eight `vercel.json` files; the workflow then leaves every project alone, so nothing is deployed twice.

### Environment variables

`.env.example` lists the names. Where each kind is set:

| Kind | Examples | Set on |
| --- | --- | --- |
| Public client configuration | `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_API_BASE_URL` | every application project, with the same values |
| Server-only credentials | `DATABASE_URL`, `FIREBASE_API_KEY`, `ASSISTANT_ENCRYPTION_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY`, `TAVILY_API_KEY` | `aqar-api` only |
| Addresses | `APP_URL`, `CORS_ALLOWED_ORIGINS` | `aqar-api` |

- **Public means public.** A value with a browser prefix is compiled into the bundle.
- **An application project never holds a server credential.** It has no server code that needs one.
- **`ASSISTANT_ENCRYPTION_KEY` stays the same across deployments.** It seals the stored provider keys, so changing it makes them unreadable.

### Old addresses

The Vite client that these applications replaced was removed on 2026-12-27 (D-018). The API project, `aqar-api`, answers on `api-aqar-crm.vercel.app`: it serves the API, the schedules, the webhooks and the OAuth return, and the root `vercel.json` redirects every old page address to the application that owns it now. `tests/old-addresses.test.ts` holds that list to `packages/ui/src/shell/nav.ts`. Rolling back never means going back to the old client; it means promoting an earlier deployment of the application.

The API used to answer on `aqar-crm-pink.vercel.app`. That domain was removed, and on 2026-12-27 it answered `DEPLOYMENT_NOT_FOUND`. Changing the API's domain means changing, together: `API_HOST` in `apps/crm-sales/zones.ts`, `NEXT_PUBLIC_API_BASE_URL` on the seven applications, `APP_URL` on `aqar-api`, the webhook and OAuth return addresses at Meta, Telegram and Resend, and the price address in the showcase site's repository. The scheduled smoke test fails when the public prices stop answering.

### Division of responsibility

CI is the gate and builds everything: install, type checks, the migration replay, the database suites and the production build. Vercel builds and serves. `deploy-changed-apps.yml` only asks Vercel to build, and never for a project whose Git integration still deploys `main`.

### One trap worth writing down

A squash-merged branch head is never an ancestor of `main`, so `git branch --contains`, an "is this
branch merged" check, and a search for the commit message under its original SHA all report "not
merged" about work that is on `main`. Read the pull request's `merge_commit_sha` instead.

## Workflows (`.github/workflows/`)

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | Every pull request, and pushes to `main` and `security/**` | Installs from `pnpm-lock.yaml`, type-checks the applications and the server, lints `firebase/firestore.rules`, proves the migration dry-run writes nothing, applies the chain to a `postgres:16-alpine` service, runs the tenant integrity audit and the tenant-boundary suite, runs the full Vitest suite and each application's own, fails when a database suite skipped, checks the style layer, builds every application |
| `e2e.yml` | Pull requests that touch its paths, nightly at 02:00, and on demand | Boots Postgres, the auth emulator, the API and the applications, then runs the Playwright journeys and visual baselines in `e2e/next` |
| `codeql.yml` | Push and pull request to `main`, and weekly | CodeQL analysis of the JavaScript and TypeScript |
| `db-migrations.yml` | Manual dispatch | Dry-run by default; applies pending migrations only when the mode is `apply` and `APPLY` is typed, against the `DATABASE_URL` secret |
| `labels.yml` | Push to `main` that changes `.github/labels.json` or the workflow itself, and manual | Applies the label taxonomy: renames the legacy names in place, then creates or updates the rest. Never deletes a label |
| `pr-labeler.yml` | Pull request | Adds `type:*` from the title's conventional-commit prefix, `area:*` from the changed paths and `size:*` from the diff. See [pr-labels](../agents/pr-labels.md) |
| `skills-index.yml` | Push to `main` that changes a skill, the catalog or the generator, and manual | Regenerates `docs/agents/skills-index.json` and `.md` and commits them as `github-actions[bot]` when they differ |
| `release.yml` | Manual dispatch with a version | Requires a green CI run on the exact `main` commit, tags it and drafts a GitHub release. `-beta.N` and `-rc.N` tags are marked as pre-releases. See [versioning](../engineering/versioning.md) |
| `smoke-deployed.yml` | Every six hours, and manual | Asks every deployed application whether it serves the right application, renders its sign-in page and reaches its API. Signs nobody in and writes nothing |
| `deploy-changed-apps.yml` | Push to `main`, every six hours, and manual | Deploys the Vercel projects a change reaches, or one by name. Off until `VERCEL_TOKEN` is set and the switch in [Quota discipline](#quota-discipline) is made |
| `branch-cleanup.yml` | Manual dispatch | Lists branches whose pull request was merged into `main` and that have not moved since, and deletes them when the mode is `delete`. Never touches a protected branch or one an open pull request uses |

## Scheduled work

`vercel.json` holds the schedules that keep the app moving: `/api/cron/social` daily at 16:00,
`/api/channels/feed` daily at 03:15 as the floor, and the `channel-sync-retry` schedule that calls the
same feed route every fifteen minutes. That route also re-reads the cited pages that are due. The feed's retry arithmetic is in [channel-sync.md](../modules/channel-sync.md).

## Containers and packages

There is no `Dockerfile`, no Compose file and no published package, on purpose. Reviewed again on 2026-12-27, after the Vite application was removed.

- **Nothing would run the image.** Seven Next.js applications and the functions in `api/` run on Vercel, and PostgreSQL on Neon. There is no long-running worker and no local disk to keep. An image would add base-image updates, scanning and a registry to look after, and no user would reach it.
- **"No packages published" on the GitHub page is not a gap.** That box is for images and libraries that something else installs. The packages in `packages/` are private and are built inside the applications. The box can be hidden from the repository's About settings.
- **Local setup is covered** by `scripts/rig-up.sh`, and CI starts its own PostgreSQL service.

Add an image when one of these becomes true: the applications leave Vercel for a server of our own, a job has to run longer than a function may, or a client asks to host the system. Then build one image for each thing that runs, from a pinned base, as a non-root user, with a health check, and publish it to GitHub Packages from `release.yml`.

## Health Checks & Monitoring

- `GET /health` on every application: the application's name, the commit it was built from and the API it calls.
- `GET /api/health`: a static body from `api/health.ts`, served by both adapters.
- `GET /api/ready`: a bounded dependency check that says which dependency answered, served by the
  Express adapter.
- `GET /api/metrics`: Prometheus text from the Express adapter. `pnpm run alerts:check` evaluates
  `ops/alerts.json` against it.
- [Observability](./observability.md) covers the metrics, readiness and alerting rules.
