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
4. Preview/production: `deploy-changed-apps.yml` is the CI-driven deploy, and D-020 records the evidence for it. Never duplicate deployments accidentally. Separate preview from production, protect production with GitHub Environment approvals where appropriate, and deploy only verified commits. The topology itself is fixed by the deployment-topology section below: one project per application and one for the API, production from `main` only, branch previews off.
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

### Deployment topology: one Vercel project per application (D-017, 2026-12-27)

**The rule:** each application under `apps/` has its own Vercel project, and `aqar-api` serves `api/` from the repository root. The settings, the quota numbers, the environment classification and the reasons live in [Deployment Overview](../../../docs/deployment/overview.md); this section is only what a change has to respect.

- **Each project reads the `vercel.json` in its own Root Directory.** A rule meant for all of them, such as `git.deploymentEnabled` (`{"**": false, "main": false}`), is written in all eight files. `crons` and `schedules` belong to `aqar-api`, in the root file.
- **Applications hold public configuration only.** Server credentials are set on `aqar-api` and nowhere else. Only `NEXT_PUBLIC_*` reaches the browser, and `ASSISTANT_ENCRYPTION_KEY` stays stable because it seals the stored provider keys.
- **A new application is four changes together:** the Vercel project, its row in `packages/ui/src/shell/apps.ts`, its host in `CORS_ALLOWED_ORIGINS`, and its host as an authorized Firebase domain. Miss the third and it deploys but cannot read one row.
- **The session does not cross origins.** A person signs in once per application. Never pass a token in a link to avoid it.
- **All projects share the daily limit** (100 on Hobby), and a change to `packages/` or the lockfile spends eight. Branch previews stay off. An Ignored Build Step does not save quota, because a cancelled deployment counts. `scripts/deploy-changed.mjs` decides what a merge deploys (D-020): a new source the API or an application is built from has to be in its list, and what to do when it cannot deploy is in the overview under Quota discipline.
- **A green merge is not a deployment.** Vercel can refuse the build and keep serving the old commit. Prove it with `node scripts/smoke-deployed.mjs --commit=<sha>`.
- **Roll an application and the API back to the same commit.** They are separate projects, and an older API may not know an action a newer application calls.

**Old addresses.** The Vite client was removed on 2026-12-27 (D-018). The API project answers on `api-aqar-crm.vercel.app`, and `aqar-crm-pink.vercel.app` no longer exists; the root `vercel.json` redirects the old page addresses, and `tests/old-addresses.test.ts` holds the list.

**The split of responsibility.** CI is the gate and already builds everything: install, type checks, the migration replay, the database suites, and the production build. Vercel builds and serves. `deploy-changed-apps.yml` asks for a deployment only when that project's Git integration is off for `main`, so nothing is deployed twice.

**One trap worth writing down.** A squash-merged branch head is never an ancestor of `main`, so `git branch --contains`, an "is this branch merged" check, and a search for the commit message under its original SHA all report "not merged" about work that is on `main`. Read the pull request's `merge_commit_sha` instead.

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
