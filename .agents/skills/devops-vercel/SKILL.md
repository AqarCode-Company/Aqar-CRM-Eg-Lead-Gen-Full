---
name: devops-vercel
description: Run the Aqar CRM delivery pipeline - CI, release and versioning, container strategy, supply chain, scheduled jobs, observability, backup and governance - against what the repository actually configures.
---
# DevOps, CI/CD, Release Engineering, and Operations

## Purpose and scope

Owns how a change reaches production and how production is kept alive: the pipeline, the release, the supply chain, the scheduled job, the signal and the backup. It does not own the code (`backend-api`), the review (`code-review`), or the placement decision that decides what is deployed (`workspace-architecture`).

## When to activate

- A workflow, a pipeline step, a required check or a branch protection change.
- A release, a tag, a version or a changelog.
- A dependency, an action pin or an audit finding.
- A scheduled job, an alert, a metric or a backup claim.
- A deployment topology change, including a new app or a new environment.

## Required investigation

### Mandatory repository discovery

Before changing anything, inspect:
- `.github/workflows/**`, `.github/labeler.yml`, issue/PR templates, CODEOWNERS, Dependabot, repository rulesets/branch protection and existing labels.
- `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` (the only lockfile and workspace file since #202), `apps/*` (seven apps since #203 and the extraction PRs), runtime versions (Node 26 in the four workflows, `engines` `^24.15.0 || ^26.0.0`), build/test scripts, server entry points, Vercel configuration, cron handlers and scheduled-job authentication.
- Dockerfiles, Compose files, `.dockerignore`, deployment manifests, `ops/**`, backup/restore scripts, health/readiness endpoints and runbooks.
- Existing skills, `AGENTS.md`, release/version policy, changelog, tags and GitHub Releases.
- Current CI run history and failed/skipped jobs when accessible.

Build an evidence-based inventory with columns: capability, current implementation, trigger, permissions/secrets, verification evidence, gap, risk, recommendation, owner/dependency. A filename alone is not proof that a capability works. Distinguish absent, partial, broken, redundant, provider-managed, and verified.

## Engineering principles

- **Treat this repository as a production CRM platform, not a collection of isolated workflow YAML files. Build a coherent, least-privilege delivery system from PR intake through verification, release, deployment, monitoring, and recovery. Optimize for safe repeatability, traceability, maintainability, and low operational toil.**
- **The workflow file is the source of truth.** A pipeline step that exists only in a document is not a gate.
- **Pin what executes.** Actions by SHA, dependencies by lockfile, and a runner by its version.
- **A release is a decision with an owner**, not a side effect of a merge.
- **Every operational claim is proved by an artifact**: a run, a log, an alert evaluation, a restore.
- **Change one thing at a time** so a failure has one candidate cause.

## Implementation guidelines

### Delivery pipeline

Design independent, composable workflows with explicit triggers, concurrency, timeouts, caching, artifacts, and clear failure behavior:
1. PR validation: frozen lockfile install; client/server type checks; lint/style; unit/contract tests; PostgreSQL migration and tenant-boundary integration tests; production build; API contract and generated-artifact drift checks.
2. Extended quality: E2E journey, accessibility, performance budgets, dependency/security scans and scheduled deep checks. Keep expensive suites scheduled or manually dispatchable only when that is justified; do not silently remove critical PR gates.
3. Main integration: re-run required gates on the exact merge commit; publish build/test evidence and preserve useful failure artifacts without secrets.
4. Preview/production: use Vercel Git integration unless evidence supports a CI-driven deploy. Never duplicate deployments accidentally. Separate preview from production, protect production with GitHub Environment approvals where appropriate, and deploy only verified commits. The topology itself is fixed by the deployment-topology section below: one app, one project, production from `main` only, routine branch previews off; the one-off cutover Preview is the documented exception.
5. Post-deploy: smoke/health checks, key CRM/API journey checks, migration status, error monitoring and rollback instructions.

Do not weaken an existing green gate to make CI pass. Detect skipped database suites, missing test reports, stale generated files and false-green jobs explicitly.

### PR intake, labels, ownership and hygiene

- Implement path-based auto-labeling with a maintained `.github/labeler.yml`; use labels that already exist or define a documented, consistent taxonomy before applying them.
- Cover domains such as frontend, backend/API, database/migrations, security, tests, docs, DevOps, accessibility, performance, integrations and release.
- Add size labels only if the repository has a reliable changed-lines policy; do not let size labels replace review.
- Validate PR title/commit conventions if release automation depends on Conventional Commits.
- Ensure PR templates request context, risk, tests, migrations, screenshots when relevant, rollout and rollback.
- Configure CODEOWNERS only from verified maintainers/teams. Do not invent owners or auto-approve.
- Consider stale issue/PR automation only with safe exclusions for pinned, blocked, security, release and actively worked items.
- Avoid noisy label churn and duplicate/conflicting automation.

### Release, changelog, semantic versioning and tags

- Establish one authoritative versioning policy. For this private CRM application, prefer a GitHub Release + annotated `vMAJOR.MINOR.PATCH` tag and generated changelog; do not publish the app to npm.
- Use Conventional Commits plus release-please or an equivalent single release orchestrator only after validating commit history and agreeing on the version source. Do not run multiple competing taggers.
- Release creation must be idempotent, protected, and based on a successful main-branch commit. Validate tag syntax, prevent overwriting existing tags, and ensure the release points to the exact tested commit.
- Generate release notes from merged PRs/labels or conventional commits; include migration notes, breaking changes, operational notes and known limitations.
- Decide whether a release is source-only, Vercel deployment, or OCI image release. Do not imply that creating a Git tag deployed production.
- Never create a tag or publish a release as a side effect of a PR validation workflow.

### Docker and container strategy

Docker is conditional, not a checkbox:
- First decide whether containers solve a real need for this repo. Vercel remains the primary deployment path unless a verified requirement calls for a standalone Express host, reproducible self-hosting, or OCI artifact.
- If justified, build a production multi-stage image for the actual Express runtime; use a supported pinned Node runtime, production-only dependencies, non-root user, minimal base, healthcheck, graceful shutdown, correct PORT binding, read-only filesystem where feasible, and a strict `.dockerignore`.
- Never bake secrets, .env files, Firebase credentials, database URLs or service tokens into image layers/build args. Use runtime secret injection.
- Add Compose only for useful local dependencies (e.g. PostgreSQL and Firebase Auth emulator) with health checks, named volumes, isolated networks and non-production credentials. Do not run a second production database inside the app container.
- Validate `docker build`, image startup, health endpoint, graceful stop and a smoke test. Pin base images by reviewed version/digest and scan the image.
- Publish to GHCR only when an actual deployment/consumption path exists. Use immutable SHA tags plus a semver tag; never rely solely on `latest`. Generate SBOM/provenance and sign images where supported and proportionate.
- Do not containerize Vercel serverless functions merely to satisfy a checklist.

### Supply-chain and security controls

- Pin third-party GitHub Actions to verified full commit SHAs; document the corresponding release tag in comments.
- Set workflow-level and job-level least-privilege permissions. Use `persist-credentials: false` unless a later step demonstrably needs write access.
- Treat PR code, artifacts, issue text and external action output as untrusted. Never expose secrets to fork PRs; avoid `pull_request_target` for executing untrusted code.
- Use Dependabot for the npm ecosystem (which covers the pnpm lockfile) and GitHub Actions; configure sensible grouping/limits and review updates rather than auto-merging untested runtime changes.
- Add CodeQL or equivalent static analysis, dependency/advisory scanning, secret scanning, and lockfile integrity checks when supported by the stack and repository settings.
- For privileged deployments use protected GitHub Environments and short-lived OIDC credentials when the provider supports it. Do not create long-lived cloud keys when OIDC is available.
- Keep logs/artifacts free of secrets, tokens, customer data and production dumps. Masking is not a substitute for not printing secrets.
- Add license/SBOM review when distributing containers or dependencies externally.

### Scheduled jobs and operational reliability

- Inventory every cron in `vercel.json`, GitHub schedules and application handlers. Record timezone, frequency, auth, idempotency, retry behavior, timeout, observability and owner.
- Prevent overlapping runs where unsafe; use durable database claims/leases for work that can overlap across instances. Retries must be bounded, idempotent and observable.
- Verify cron authentication and avoid query-string secrets. Handle provider schedule limits and document provider-managed schedules distinctly from GitHub schedules.
- Alert on repeated failures, missed runs and queue/backlog growth; do not treat a successful HTTP response as proof of business completion.

### Observability, backup and disaster recovery

- Define structured logs with correlation/request IDs and redaction; track API error rate/latency, DB pool/connection health, cron outcomes, webhook failures, queue age, deployment health and frontend exceptions.
- Provide liveness/readiness semantics that do not leak secrets or sensitive infrastructure details.
- Verify backup schedule, retention, encryption, access controls, restore procedure, RPO/RTO assumptions and last restore-drill evidence.
- Run restore drills only against isolated disposable databases. Never overwrite production or use production credentials in CI.
- Document incident triage, rollback, feature disablement, migration compatibility and recovery ownership.

### Repository policy and governance

- Document required status checks and branch protection/ruleset recommendations; do not change GitHub repository settings unless explicitly authorized and the integration supports it.
- Protect `main`, require PR review and passing required checks, prevent force-push/deletion, and use signed commits/tags if the team's actual setup supports them.
- Keep generated release assets and reports reproducible. Do not commit runtime output, secrets, caches or generated binaries unless the repo explicitly requires them.

### Execution discipline

1. Start with an inventory and a prioritized gap register; preserve working behavior.
2. Separate safe repository changes from account-level settings/secrets/provider configuration.
3. Implement in small, reviewable PRs. Avoid changing production deployment targets or database topology without explicit approval.
4. Test YAML syntax/schema, action pin validity, label path rules, release dry-run/idempotency, Docker build/runtime when applicable, and each workflow trigger.
5. Verify exact commit checks. Report actual run IDs/results, not assumptions. If external rate limits or missing secrets block deployment, continue all independent local/CI work and mark only the blocked verification.
6. Update runbooks, this skill, its Arabic companion and the skill catalog when durable operational rules change.
7. Finish with a capability matrix: implemented, verified, partially verified, blocked, intentionally not applicable, plus evidence and next owner.

### Deployment topology: one app, one Vercel project (decided 2026-12-22)

**The rule:** one app, one Vercel project. The seven directories under `apps/` are ownership boundaries, not deployables. The decision, the reasons it was taken, the project settings, the quota numbers, the switchover order and the environment classification live in [Deployment Overview](../../../docs/deployment/overview.md); this section is only what a change has to respect.

- **Root Directory is the app.** Install and build run from the monorepo root with a filter, so the lockfile and the workspace are reachable, and the app builds with its own `next build`.
- **Environment variables are set once, at project level.** Only `NEXT_PUBLIC_*` is compiled into the browser bundle, and `ASSISTANT_ENCRYPTION_KEY` stays stable because it seals the stored provider keys.
- **Production deploys from `main` only, and preview deployments stay off for branches.** A push that touches no code uses an Ignored Build Step rather than rebuilding identical input.
- **Never connect the seven as separate projects.** Each connected project spends a deployment slot on every push, which is how the daily allowance disappears.
- **The switchover is: change the Root Directory, verify on the domain, then delete `src/`.** Reverting the Root Directory is a rollback only until `src/` is deleted: after that the old client cannot be rebuilt from the current commit, and the recovery paths are a prior production deployment or restoring the legacy source from a known-good revision. A Vercel instant rollback works in both cases.
- **The switchover commit moves the root `vercel.json` blocks.** With a Root Directory set, Vercel reads `vercel.json` from that directory, so `buildCommand`, `outputDirectory`, `rewrites`, `headers`, `crons`, `schedules` and `git.deploymentEnabled` have to move into the app's own configuration or the deployment loses its schedules, its `/api` routing and its main-only deploy gate.

- **The session does not share across origins.** Seven projects mean seven origins, and a Firebase session established on one does not authenticate on another - so either seven sign-ins or real SSO work that nobody has scoped or costed.
- **The shell would have to be kept identical in seven places.** Navigation, layout and the style layer are the same for every app; keeping seven copies in step is precisely what kept breaking here.
- **Seven of everything else:** environment sets, project configurations, accessibility targets and baseline sets, each of which drifts on its own schedule.
- **The deployment quota.** Every push spends one deployment slot per connected project. Seven extra projects turn one push into eight slots, out of a Hobby account's hundred per rolling day.

**Project shape.** Concretely, for the app in `apps/crm-sales`:

- **Root Directory:** `apps/crm-sales`.
- **Include files outside the Root Directory in the Build Step:** on. The lockfile and the workspace live at the repository root, so the build has to reach them.
- **Install Command:** `cd ../.. && pnpm install --frozen-lockfile --filter @aqar/crm-sales...` (run from the monorepo root; the trailing `...` includes the selected app's workspace dependencies, following [Vercel filtered installs](https://vercel.com/docs/monorepos#filtered-installs)).
- **Build Command:** `cd ../.. && pnpm --filter @aqar/crm-sales build`. The filter is the `name` in that app's `package.json`, and the app builds with its own `next build`.
- **Output:** the default `.next`. Do not set `outputDirectory` to `dist`: that is the old Vite client's output, and the root `vercel.json` still describes the pre-switchover shape.
- **Environment variables:** set once, at project level. One project serves the app and the API once the cutover prerequisite below is met, and the public and the server-only values then live in the same place; only `NEXT_PUBLIC_*` is compiled into the browser bundle. A value copied into a second project by hand is the drift this shape exists to remove.

**Quota discipline, with the numbers.** Vercel's published limits are 100 deployments per 86400 seconds on Hobby/Free and 6000 per 86400 seconds on Pro ([Vercel Limits](https://vercel.com/docs/limits), checked 2026-12-22). Treat the 86400 seconds as the enforced window, not a calendar-day reset. Therefore:

- Production deployments come from `main` only. `vercel.json` already carries `git.deploymentEnabled` with `"**": false, "main": true`, which is this rule in configuration.
- Routine branch preview deployments stay off: CI already builds and verifies ordinary changes. The sole exception is the one-off cutover proof in step 5 below; enable a Preview deployment for that check only, use isolated test data and Preview-only secrets, then disable branch previews again.
- A push that touches no code uses an Ignored Build Step to avoid rebuilding identical input. This cancels the build, but Vercel documents that canceled deployments still count toward deployment and concurrent-build limits; do not describe it as quota-free ([Monorepos](https://vercel.com/docs/monorepos)).
- Never connect the seven as separate projects. Each connected project spends a slot on every push, which is how a hundred-deployment day disappears before lunch.

**The switchover, in order.**

1. The old app stays live in `src/`. Nothing is removed first.
2. The new app is built in its own directory until it covers every screen.
3. The full gate is green on the exact commit.
4. **Prove the API before touching the setting.** Every handler in the repository-root `api/` - `api/v1`, `api/cron`, `api/channels`, `api/webhooks`, `api/db`, `api/social`, `api/sheets`, `api/email`, `api/health.ts` and the shared `api/_lib` - is either moved into `apps/crm-sales` or proven to stay served by this project. `apps/crm-sales` has no `api/` or `app/api/` today, and Vercel builds only the functions inside the configured Root Directory, so skipping this step cuts the UI over without its API.
5. **Run the cutover proof on one throwaway Preview deployment.** Enable Preview for the cutover branch for this check only, with Preview-only secrets, test data and isolated downstream effects. On that deployment, make authenticated requests to every existing API route and directly request both legacy Cron Job paths (`/api/cron/social` and `/api/channels/feed`); legacy `crons` run only on Production, so these requests test the handlers, not Vercel's scheduled delivery. For `channel-sync-retry` (the `schedules` entry), open Vercel Dashboard → Observability → Schedules, select Preview and the cutover branch, open that schedule, choose **Run Schedule**, then inspect its execution history. Preview schedules start inactive and require this explicit run. Record the responses and execution result, then disable branch Preview deployments again. This is the sole exception to the routine no-preview policy: it proves which functions and schedules this project serves.
6. Change the Root Directory setting to that app's directory. The domain does not change - it is the same project.
7. **A production deployment of the verified commit succeeds, and it is the deployment the domain serves.** Changing the setting does not create a deployment, and a deployment started before the change still builds the old root Vite app, so a green check here can be the old client. Compare the deployed commit sha with the verified one before testing the domain.
8. Verify on the domain: the replacement's routes answer, both cron targets resolve, and `channel-sync-retry` fires on the new deployment.
9. Delete `src/` in a commit that names what it removed and why.

**Rollback** before step 9 is a Vercel instant rollback to the previous production deployment, or reverting the Root Directory setting. After step 9 it is only the first of those: once `src/` is gone from `main`, reverting the setting cannot rebuild the old client from the current commit, so the recovery paths are a prior production deployment or restoring the legacy source and its build settings from a known-good revision. The deleted code stays in history, so neither path is an emergency, but the setting alone stops being a rollback.

**The split of responsibility.** CI is the gate and already builds everything: install, type checks, the migration replay, the database suites, and the production build. Vercel builds and deploys. Do not create routine branch previews merely to repeat CI. The sole exception is the one-off cutover Preview in step 5, which verifies live API routing and manually invoked Schedule delivery; disable it immediately after recording the evidence. No CI step deploys what Vercel is about to build.

**One trap worth writing down.** A squash-merged branch head is never an ancestor of `main`, so `git branch --contains`, an "is this branch merged" check, and a search for the commit message under its original SHA all report "not merged" about work that is on `main`. Read the pull request's `merge_commit_sha` instead.

**What the tree still contradicts.** The root `vercel.json` is the pre-switchover configuration: `buildCommand` is `pnpm run build`, `outputDirectory` is `dist`, and the blocks the app needs - `rewrites`, `headers`, `crons`, `schedules` and `git.deploymentEnabled` - are declared there. With a Root Directory set, Vercel reads `vercel.json` from that directory, so the switchover commit must carry every block into `apps/crm-sales/vercel.json`: filtered monorepo-root `buildCommand` (`cd ../.. && pnpm --filter @aqar/crm-sales build`), `outputDirectory` set to `.next` (not legacy Vite `dist`), and all five existing blocks. Two of them do not look like routing and are the easy ones to drop: `schedules` carries the fifteen-minute `channel-sync-retry` invocation of `/api/channels/feed`, and `git.deploymentEnabled` (`{"**": false, "main": true}`) is what keeps deployments to `main` only. Losing either removes the retry loop or opens every branch to a deployment, and losing the rest costs the `/api` routing. Moving them is part of the switchover, not a later cleanup. [Deployment Overview](../../../docs/deployment/overview.md) holds the complete transfer list and is the authority if the two disagree.

`.env.example` is the variable inventory; the classification of what may reach the browser is in the deployment overview.

### The required checks, by name

The name a pull request shows is the workflow's job name, not its file name:

| Check | Workflow | Runs on |
|---|---|---|
| `Verify application` | `ci.yml` | every pull request, every push to `main` and `security/**`, manual dispatch |
| `Browser accessibility and responsive audit` | `a11y-browser.yml` | a pull request, against a local rig with Chrome |
| `Analyze JavaScript and TypeScript` | `codeql.yml` | push, schedule, pull request |
| `Refresh the generated skills index` | `skills-index.yml` | push to `main`, where it commits the regenerated index |

Which of them are required is a repository setting, not a file in the tree. Read it before relying on it:

```bash
gh api repos/{owner}/{repo}/branches/main/protection --jq '.required_status_checks.contexts'
```

A workflow renamed without updating that setting silently stops gating: the protection list keeps waiting for a name nothing produces, or the new name is not required at all. A rename is a two-step change - the workflow, then the setting - and the second step needs the owner.

### Rolling back a deployment

Vercel Git deployments are rolled back by moving the alias, not by rebuilding. `vercel rollback [deployment-id or url]` points the production domain at an earlier deployment, `vercel rollback status` shows a job still in flight, and `--json` and `-y` exist for scripted use. What that means for this project:

- **On the Hobby plan only the immediately previous production deployment is eligible.** Asking for an older one fails with "To rollback further than the previous production deployment, upgrade to pro." This project is on that plan, so a rollback is one step back and the recovery for a bad deploy two steps back is a forward fix.
- **A rollback turns off auto-assignment of production domains.** New pushes to `main` stop going live until a deployment is promoted; `vercel promote <deployment-id or url>` restores normal behaviour. A rollback nobody undid looks exactly like a deploy pipeline that quietly stopped.
- **Only deployments previously aliased to production are eligible**, so a preview that never took the production domain cannot be a rollback target.
- **The target deployment's cron definitions come back with it**, and environment-variable changes made in the dashboard do not apply to the rolled-back build. A rollback is not a configuration change.
- **One rollback or promotion per project at a time**; a second request is rejected with a 409 while the first is in flight, and a job still running after 3 minutes is treated as stale.

Rolling back is a production mutation: it needs the authorization the safety boundaries above require, and the rollback and its incident note are recorded together.

## Anti-patterns

- A gate described in a document that no workflow runs.
- A floating action tag or an unpinned dependency in a workflow that has repository secrets.
- A release cut by hand from a branch that is not the verified head.
- A preview deployment treated as production, or the reverse.
- A backup claimed from a configuration rather than from a restore.
- A scheduled job without a failure path, an alert or a log line that says what happened.
- A pipeline change mixed into a feature change, so a red run has two candidate causes.
- A production credential in a workflow that runs on a fork.

## Security considerations

### Safety boundaries

Never deploy, promote, roll back, modify production settings, rotate secrets, change DNS, alter repository protection, publish an image/release, or run destructive backup/restore drills without explicit authorization. Do not merge PRs just because automation is green. Do not invent secrets, owners, release versions, registry targets or hosting requirements.

- **A workflow that runs on a pull request is code from the pull request.** Secrets belong to a job that runs on `main`, never to `pull_request` from a fork.
- **Every secret has one home**: an Actions secret, an environment secret with a reviewer, or the host's own configuration. Never a file, never a log, never a comment.
- **A supply-chain control is only real when it fails.** An audit, a dependency review or a CodeQL run that cannot fail the build is a report, not a control, and the skill says which it is.
- **A deployment is a mutation.** A manual dispatch, a confirmation input and a pinned host are the shape of a production change here; removing one of them is a security change.

## Testing and validation

- A pipeline change is proved by a run of that workflow on the change itself, not by reading the YAML.
- A release is proved by the tag, the commit it points at and the run that produced the artifact.
- An operational claim is proved by the artifact it names: a metrics response, an alert evaluation, a restore record.
- Report the run id, the commit and the outcome, and say what was not exercised.

## Definition of done

- The pipeline, the pin and the required check exist in the tree, and a run of them is cited.
- The release, if any, names its version, its tag and the commit it points at.
- Every operational claim carries the artifact that proves it, or is labelled unproven.
- No secret, no customer datum and no internal host appears in a workflow, a log or a report.
- A change to the topology states what is deployed where, and whether that is current or target.

## Related skills

`workspace-architecture` for what is deployed where, `testing-quality` for what the pipeline runs, `security-review` for the supply-chain and deployment boundary, `issue-delivery` for the PR the pipeline judges, `database-operations` for backup and restore.
