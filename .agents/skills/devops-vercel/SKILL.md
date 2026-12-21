---
name: devops-vercel
description: Audit, design, implement, and verify repository-wide DevOps automation for GitHub Actions, Vercel, Express, releases, labels, version tags, Docker/OCI, supply chain, secrets, observability, backups, and recovery.
---
# DevOps, CI/CD, Release Engineering, and Operations

## Mission
Treat this repository as a production CRM platform, not a collection of isolated workflow YAML files. Build a coherent, least-privilege delivery system from PR intake through verification, release, deployment, monitoring, and recovery. Optimize for safe repeatability, traceability, maintainability, and low operational toil.

## Mandatory repository discovery
Before changing anything, inspect:
- `.github/workflows/**`, `.github/labeler.yml`, issue/PR templates, CODEOWNERS, Dependabot, repository rulesets/branch protection and existing labels.
- `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` (the only lockfile and workspace file since #202), `apps/*` once they exist, runtime versions (Node 26 in the four workflows, `engines` `^24.15.0 || ^26.0.0`), build/test scripts, server entry points, Vercel configuration, cron handlers and scheduled-job authentication.
- Dockerfiles, Compose files, `.dockerignore`, deployment manifests, `ops/**`, backup/restore scripts, health/readiness endpoints and runbooks.
- Existing skills, `AGENTS.md`, release/version policy, changelog, tags and GitHub Releases.
- Current CI run history and failed/skipped jobs when accessible.

Build an evidence-based inventory with columns: capability, current implementation, trigger, permissions/secrets, verification evidence, gap, risk, recommendation, owner/dependency. A filename alone is not proof that a capability works. Distinguish absent, partial, broken, redundant, provider-managed, and verified.

## Delivery pipeline
Design independent, composable workflows with explicit triggers, concurrency, timeouts, caching, artifacts, and clear failure behavior:
1. PR validation: frozen lockfile install; client/server type checks; lint/style; unit/contract tests; PostgreSQL migration and tenant-boundary integration tests; production build; API contract and generated-artifact drift checks.
2. Extended quality: E2E journey, accessibility, performance budgets, dependency/security scans and scheduled deep checks. Keep expensive suites scheduled or manually dispatchable only when that is justified; do not silently remove critical PR gates.
3. Main integration: re-run required gates on the exact merge commit; publish build/test evidence and preserve useful failure artifacts without secrets.
4. Preview/production: use Vercel Git integration unless evidence supports a CI-driven deploy. Never duplicate deployments accidentally. Separate preview from production, protect production with GitHub Environment approvals where appropriate, and deploy only verified commits.
5. Post-deploy: smoke/health checks, key CRM/API journey checks, migration status, error monitoring and rollback instructions.

Do not weaken an existing green gate to make CI pass. Detect skipped database suites, missing test reports, stale generated files and false-green jobs explicitly.

## PR intake, labels, ownership and hygiene
- Implement path-based auto-labeling with a maintained `.github/labeler.yml`; use labels that already exist or define a documented, consistent taxonomy before applying them.
- Cover domains such as frontend, backend/API, database/migrations, security, tests, docs, DevOps, accessibility, performance, integrations and release.
- Add size labels only if the repository has a reliable changed-lines policy; do not let size labels replace review.
- Validate PR title/commit conventions if release automation depends on Conventional Commits.
- Ensure PR templates request context, risk, tests, migrations, screenshots when relevant, rollout and rollback.
- Configure CODEOWNERS only from verified maintainers/teams. Do not invent owners or auto-approve.
- Consider stale issue/PR automation only with safe exclusions for pinned, blocked, security, release and actively worked items.
- Avoid noisy label churn and duplicate/conflicting automation.

## Release, changelog, semantic versioning and tags
- Establish one authoritative versioning policy. For this private CRM application, prefer a GitHub Release + annotated `vMAJOR.MINOR.PATCH` tag and generated changelog; do not publish the app to npm.
- Use Conventional Commits plus release-please or an equivalent single release orchestrator only after validating commit history and agreeing on the version source. Do not run multiple competing taggers.
- Release creation must be idempotent, protected, and based on a successful main-branch commit. Validate tag syntax, prevent overwriting existing tags, and ensure the release points to the exact tested commit.
- Generate release notes from merged PRs/labels or conventional commits; include migration notes, breaking changes, operational notes and known limitations.
- Decide whether a release is source-only, Vercel deployment, or OCI image release. Do not imply that creating a Git tag deployed production.
- Never create a tag or publish a release as a side effect of a PR validation workflow.

## Docker and container strategy
Docker is conditional, not a checkbox:
- First decide whether containers solve a real need for this repo. Vercel remains the primary deployment path unless a verified requirement calls for a standalone Express host, reproducible self-hosting, or OCI artifact.
- If justified, build a production multi-stage image for the actual Express runtime; use a supported pinned Node runtime, production-only dependencies, non-root user, minimal base, healthcheck, graceful shutdown, correct PORT binding, read-only filesystem where feasible, and a strict `.dockerignore`.
- Never bake secrets, .env files, Firebase credentials, database URLs or service tokens into image layers/build args. Use runtime secret injection.
- Add Compose only for useful local dependencies (e.g. PostgreSQL and Firebase Auth emulator) with health checks, named volumes, isolated networks and non-production credentials. Do not run a second production database inside the app container.
- Validate `docker build`, image startup, health endpoint, graceful stop and a smoke test. Pin base images by reviewed version/digest and scan the image.
- Publish to GHCR only when an actual deployment/consumption path exists. Use immutable SHA tags plus a semver tag; never rely solely on `latest`. Generate SBOM/provenance and sign images where supported and proportionate.
- Do not containerize Vercel serverless functions merely to satisfy a checklist.

## Supply-chain and security controls
- Pin third-party GitHub Actions to verified full commit SHAs; document the corresponding release tag in comments.
- Set workflow-level and job-level least-privilege permissions. Use `persist-credentials: false` unless a later step demonstrably needs write access.
- Treat PR code, artifacts, issue text and external action output as untrusted. Never expose secrets to fork PRs; avoid `pull_request_target` for executing untrusted code.
- Use Dependabot for the npm ecosystem (which covers the pnpm lockfile) and GitHub Actions; configure sensible grouping/limits and review updates rather than auto-merging untested runtime changes.
- Add CodeQL or equivalent static analysis, dependency/advisory scanning, secret scanning, and lockfile integrity checks when supported by the stack and repository settings.
- For privileged deployments use protected GitHub Environments and short-lived OIDC credentials when the provider supports it. Do not create long-lived cloud keys when OIDC is available.
- Keep logs/artifacts free of secrets, tokens, customer data and production dumps. Masking is not a substitute for not printing secrets.
- Add license/SBOM review when distributing containers or dependencies externally.

## Scheduled jobs and operational reliability
- Inventory every cron in `vercel.json`, GitHub schedules and application handlers. Record timezone, frequency, auth, idempotency, retry behavior, timeout, observability and owner.
- Prevent overlapping runs where unsafe; use durable database claims/leases for work that can overlap across instances. Retries must be bounded, idempotent and observable.
- Verify cron authentication and avoid query-string secrets. Handle provider schedule limits and document provider-managed schedules distinctly from GitHub schedules.
- Alert on repeated failures, missed runs and queue/backlog growth; do not treat a successful HTTP response as proof of business completion.

## Observability, backup and disaster recovery
- Define structured logs with correlation/request IDs and redaction; track API error rate/latency, DB pool/connection health, cron outcomes, webhook failures, queue age, deployment health and frontend exceptions.
- Provide liveness/readiness semantics that do not leak secrets or sensitive infrastructure details.
- Verify backup schedule, retention, encryption, access controls, restore procedure, RPO/RTO assumptions and last restore-drill evidence.
- Run restore drills only against isolated disposable databases. Never overwrite production or use production credentials in CI.
- Document incident triage, rollback, feature disablement, migration compatibility and recovery ownership.

## Repository policy and governance
- Document required status checks and branch protection/ruleset recommendations; do not change GitHub repository settings unless explicitly authorized and the integration supports it.
- Protect `main`, require PR review and passing required checks, prevent force-push/deletion, and use signed commits/tags if the team's actual setup supports them.
- Keep generated release assets and reports reproducible. Do not commit runtime output, secrets, caches or generated binaries unless the repo explicitly requires them.

## Execution discipline
1. Start with an inventory and a prioritized gap register; preserve working behavior.
2. Separate safe repository changes from account-level settings/secrets/provider configuration.
3. Implement in small, reviewable PRs. Avoid changing production deployment targets or database topology without explicit approval.
4. Test YAML syntax/schema, action pin validity, label path rules, release dry-run/idempotency, Docker build/runtime when applicable, and each workflow trigger.
5. Verify exact commit checks. Report actual run IDs/results, not assumptions. If external rate limits or missing secrets block deployment, continue all independent local/CI work and mark only the blocked verification.
6. Update runbooks, this skill, its Arabic companion and the skill catalog when durable operational rules change.
7. Finish with a capability matrix: implemented, verified, partially verified, blocked, intentionally not applicable, plus evidence and next owner.

## Safety boundaries
Never deploy, promote, roll back, modify production settings, rotate secrets, change DNS, alter repository protection, publish an image/release, or run destructive backup/restore drills without explicit authorization. Do not merge PRs just because automation is green. Do not invent secrets, owners, release versions, registry targets or hosting requirements.

## Independent deployments for the seven apps (target, after #200 P8)

One app per journey, each deployed on its own, over one central API and one database. Apply this section when an app is created or a deployment is added; until then `vercel.json` still describes a single project.

- **Per-app build and environment.** Each app declares its own build command, output, Node version, API base URL and auth callback per environment. A shared environment variable is documented once with its owner; a secret is never copied into seven dashboards by hand.
- **Selective invalidation.** A change under `apps/<one>/` runs that app's checks and deploy only. A change to a shared package or to the lockfile runs every app that depends on it, and the dependency graph is the source of that decision, not a guess. Deploying all seven on every commit is the failure mode this rule exists to prevent.
- **Preview and production stay separate.** Preview deployments get their own credentials and their own callbacks, are never indexed, and never become the registered callback of a production app.
- **Health and smoke per app.** A health endpoint plus a smoke check that the app loads, authenticates and reads one real record from the central API. A green build is not a working deployment.
- **Rollback is per app.** Each app can return to its previous deployment without touching the others, and a database migration that already ran is not rolled back by redeploying an app.
- **Cross-app navigation is part of deployment.** The host allow-list for return URLs, the CORS origins and the cookie domain are deployment configuration, and a new app is not live until all three are registered on the API.
- **A change to the shared contract is a coordinated release.** Publish the contract before the apps that consume it, keep the old shape until every consumer has moved, and never ship a breaking contract and its consumers in one unreviewable step.
- **Docker stays conditional per app.** The rule in this skill does not change because there are seven apps: containerise only where a verified requirement exists, and never as a substitute for a per-app build.

## Per-app environment matrix (target, after #203)

Seven deployments mean seven environments, and the way this goes wrong is a server secret copied into an app so the app "just works". `.env.example` is the current inventory; the matrix below is how it splits.

| Variable kind | Examples today | Owner after the split |
|---|---|---|
| Public client configuration | `VITE_FIREBASE_*` (`NEXT_PUBLIC_*` after #203) | Every app, one value each, safe to ship to the browser |
| Per-app address and callback | `APP_URL`, auth callback, API base URL | Each app, different per environment |
| Server-only credentials | `DATABASE_URL`, `FIREBASE_API_KEY`, `ASSISTANT_ENCRYPTION_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY` | The central API only |

- **A secret never enters an app environment** unless that app itself calls the provider, and then only that one secret. An app that holds `DATABASE_URL` is a second database client nobody reviewed.
- **Public means public.** A value prefixed for the browser is compiled into the bundle; treat every one as published. The rename from `VITE_` to `NEXT_PUBLIC_` is a rename, not a change of exposure.
- **Per-app values are per environment.** Preview and production differ in `APP_URL`, callback and API base URL. A preview deployment that points at the production API is a preview that writes production data.
- **`ASSISTANT_ENCRYPTION_KEY` stays stable across deploys** and is not rotated casually: it seals provider keys at rest, so rotating it makes stored keys unreadable by design.
- **One documented matrix, one owner per row.** The matrix says for each variable who sets it, where, and whether an app may read it. A variable that exists in a dashboard but not in the matrix is undocumented configuration, and it will be the one that breaks a rollout.
- **What makes it real:** the first `apps/<app>` with its own environment file, a row in the matrix, and a preview deployment proving its callback and API base URL are the preview ones.
