# Principal DevOps / Platform Engineering Task
## Repository-wide Automation, Release Engineering, Container Strategy & Production Readiness

**Repository:** `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`  
**Role:** Act as a Principal DevOps Engineer, Platform Engineer, Release Engineer, Application Security Engineer, and SRE.  
**Outcome:** Turn the repository's delivery and operations into a complete, auditable, low-friction production workflow. Do not merely write a proposal: inspect the real repository, identify verified gaps, implement safe repository-level improvements, test them, and open a focused PR.

---

## 0. Mandatory context and rules

1. Read `AGENTS.md`, `.agents/skills/devops-vercel/SKILL.md`, its Arabic companion, `.agents/skills/skill-maintenance/SKILL.md`, `.agents/skills/git-workflow/SKILL.md`, and `.agents/skills/testing-quality/SKILL.md`. Read other directly affected skills.
2. Read `docs/architecture/overview.md`, `docs/agents/skills-catalog.md`, the deployment/operations docs, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `vercel.json`, `server.ts`, all workflow files, and relevant scripts.
3. Existing verified architecture: React 19 + TypeScript + Vite 8; pnpm workspace (`packageManager` pins pnpm, `pnpm-lock.yaml` and `pnpm-workspace.yaml`, no `bun.lock` since #202); Express adapter in `server.ts`; Vercel serverless adapter in `api/`; PostgreSQL/Neon; Firebase Authentication; GitHub Actions; Vercel is the current production deployment path. Preserve this unless repository evidence proves a necessary change.
4. Existing verified automation includes PR/main CI with a frozen pnpm install, client/server typechecks, Firebase rules lint, PostgreSQL migrations, tenant-integrity audit, tenant-boundary tests, unit/contract/integration tests, style validation and production build; scheduled/manual E2E; Dependabot on the npm ecosystem, which covers the pnpm lockfile, and for GitHub Actions. Do not recreate these blindly.
5. Current evidence shows no `.github/workflows/auto-labeler.yml`, no `.github/labeler.yml`, and no dedicated release workflow at the time this prompt was authored. Verify the current branch before relying on that observation.
6. Vercel deployment is intentionally controlled through `vercel.json` Git settings. Do not create a second deployment pipeline or move production hosting to Docker without a proven requirement and explicit approval.
7. Never claim a workflow, test, deployment, release, tag, Docker build or restore drill passed unless it actually ran against the exact commit/environment.
8. Work in a dedicated branch and PR. Do not commit directly to `main`, merge, publish, deploy, change account settings, rotate secrets, alter DNS, or change branch protection without explicit authorization.

## 1. Build an evidence-based DevOps inventory first

Inspect the whole repo and GitHub configuration available to you. Produce a matrix:

| Capability | Existing implementation | Trigger | Permissions/secrets | Evidence | Gap/risk | Recommendation |
|---|---|---|---|---|---|---|

Classify each capability as **verified / partial / broken / absent / redundant / provider-managed / intentionally not applicable / blocked**.

Inspect at minimum:
- GitHub Actions: CI, E2E, schedules, workflow dependencies, concurrency, timeouts, caching, artifacts, skipped jobs, failure notifications.
- PR lifecycle: auto-labeler, issue/PR templates, title validation, CODEOWNERS, reviewer routing, stale automation, duplicate labels, PR size labels.
- Branch governance: required checks, main protection, merge queue, linear history, signed commits/tags, rulesets. Inspect and recommend; do not mutate account settings without approval.
- Release engineering: Conventional Commits, version source, changelog, GitHub Releases, annotated tags, release notes, tag immutability, rollback semantics.
- Docker/OCI: Dockerfile, multi-stage build, Compose, .dockerignore, image scans, GHCR, SBOM, provenance, signing, runtime/health/shutdown.
- Supply chain: pinned action SHAs, Dependabot, CodeQL, dependency audits, secret scanning, lockfile integrity, artifact provenance, OIDC.
- Vercel/Express: preview/production boundaries, Git integration, cron routes, env requirements, health checks, runtime compatibility, deploy checks, rollback.
- Operations: structured logs, error tracking, metrics, alert checks, scheduled jobs, webhook retries, backups, restore drills, incident runbooks, RPO/RTO.
- Developer experience: local setup parity, reproducible commands, PR feedback speed, cache correctness, clear workflow summaries.

Do not confuse a workflow filename with a working control. Inspect actual triggers, job conditions, permissions, secrets exposure, branch filters and recent run evidence.

## 2. PR automation and auto-labeler

Implement a path-based labeler if absent or incomplete:
- Create/maintain `.github/labeler.yml` using actual repository paths.
- Reuse existing labels; if taxonomy is missing, define a minimal consistent taxonomy and document the labels that a repository admin must create.
- Cover at least: frontend, backend/api, database/migrations, security, tests, docs, devops, accessibility, performance, integrations, release.
- Support multiple labels when a PR spans multiple domains.
- Avoid labels based only on PR title/body where path evidence is stronger.
- Add safe PR title/commit validation only if needed by the chosen release strategy.
- Improve PR template with risk, scope, tests, migration, rollout/rollback and screenshots/accessibility evidence where applicable.
- Add CODEOWNERS only for verified GitHub users/teams; never invent owners.
- Add stale automation only if it will not close security, release, blocked, pinned or actively maintained work.
- Pin every third-party Action to a verified full commit SHA and document its upstream tag.

Test labeler rules against representative paths and explain any GitHub label creation that still requires repository-admin access.

## 3. Release engineering: versions, changelog and Git tags

Select exactly one release strategy:
- Prefer Conventional Commits + one release orchestrator (e.g. release-please) if commit/PR conventions can be enforced safely.
- For this private web application, create GitHub Releases and annotated `vMAJOR.MINOR.PATCH` tags; do not publish to npm.
- Do not introduce competing release-drafter/release-please/semantic-release taggers.
- Release must run only from protected `main`, after required CI is green, and must be idempotent.
- Validate release version and tag syntax, ensure the tag does not already exist, and point it to the exact verified main commit.
- Generate meaningful release notes/changelog from merged PRs or conventional commits.
- Include migration notes, breaking changes, operational changes, known issues and rollback guidance.
- Separate source release from Vercel production deployment. A tag or GitHub Release is not proof of deployment.
- Provide a dry-run or preview path. Do not create a real release/tag during PR validation.
- Protect release credentials and permissions; use the smallest write scope possible.

If commit history is not ready for automation, first add conventions/templates and document a staged adoption plan instead of generating incorrect versions.

## 4. Docker: decide based on architecture, then implement only if justified

Evaluate whether Docker adds value to the current Vercel-first architecture:
- The Express adapter may justify a standalone container only for a documented self-hosting/alternate-hosting requirement.
- Vercel serverless functions should not be wrapped in Docker just to tick a box.
- Local PostgreSQL/Firebase emulator Compose may be useful if it improves onboarding and test parity; compare it with the current CI rig before adding duplication.

If Docker is justified:
- Multi-stage production Dockerfile; minimal supported pinned runtime; production-only dependencies; non-root user; strict .dockerignore; correct PORT binding; healthcheck; graceful shutdown; signal handling; read-only filesystem where feasible.
- Runtime secrets only; never bake .env, Firebase credentials, DATABASE_URL, API keys or tokens into layers/build args.
- Compose with healthchecks, named volumes, isolated networks and fake/local-only credentials.
- Validate build, startup, health, shutdown and smoke tests.
- Add image vulnerability scanning and SBOM/provenance. Pin base image and actions.
- Publish to GHCR only if there is a real deployment/consumption target. Use immutable SHA tags and semver tags; do not depend on latest.
- Document image retention and rollback strategy.

If not justified, record **Docker intentionally not added** with evidence and exact trigger that would change the decision.

## 5. CI quality and performance

Preserve existing verified checks. Identify missing gates, redundant steps, and expensive checks:
- frozen lockfile and runtime pinning;
- client and server type checks;
- lint/style;
- unit, contract, PostgreSQL integration and tenant-isolation tests;
- migrations against disposable PostgreSQL;
- build and generated artifact/contract drift;
- E2E and accessibility;
- dependency/security/static analysis;
- artifact upload only when useful and sanitized.

Use dependency caching correctly and measure rather than assume speedups. Use concurrency cancellation only where safe; do not cancel release, migration or deployment steps after they have started. Add timeouts and useful summaries. Make skipped critical tests fail closed.

## 6. Supply-chain, credentials and permissions

- Pin all external actions to verified full SHAs; verify each SHA maps to the intended release.
- Set `permissions: {}` or the narrowest required permissions, then elevate only on jobs that need it.
- Keep `persist-credentials: false` unless Git write access is necessary.
- Never expose secrets to fork PRs; do not execute untrusted PR code with `pull_request_target`.
- Use Dependabot for the npm ecosystem (it covers the pnpm lockfile) and for Actions; add reasonable grouping/limits and avoid blind auto-merge.
- Evaluate CodeQL, dependency review/audit, secret scanning and license checks.
- Use GitHub Environments for production approvals and OIDC for cloud auth where supported.
- Do not echo secrets or upload env files, production dumps, browser auth state or sensitive logs.
- Document secrets by name, scope, consumer and rotation owner; do not ask the user to paste secret values.

## 7. Vercel, scheduled jobs and post-deploy verification

- Keep Vercel Git integration as the deployment source unless evidence proves otherwise.
- Verify Preview/Production branch mapping and avoid duplicate deploy workflows.
- Add required deployment checks or post-deploy smoke checks where supported.
- Inventory every cron in `vercel.json`, GitHub schedules and code. Document UTC/timezone, auth, owner, expected effects, idempotency, overlap behavior, retries, timeout and alert.
- Ensure cron endpoints authenticate without query-string secrets and return observable outcomes.
- Check provider schedule limits and make provider-managed jobs explicit.
- Add post-deploy health and critical API journey checks that do not require production customer data.
- Document rollback and DB migration compatibility. Do not auto-run destructive down migrations.

## 8. Observability, backups and incident response

- Audit structured logs, correlation IDs, redaction, API latency/error metrics, DB health, webhook outcomes, cron outcomes, queue/backlog age and frontend exceptions.
- Verify liveness/readiness endpoints are accurate and non-sensitive.
- Inspect backup schedule, encryption, retention, access controls and restore evidence.
- Add a restore drill only against an isolated disposable database; never production.
- Document RPO/RTO assumptions, incident severity, triage, rollback, feature disablement, escalation and postmortem template.
- Alert on repeated job failure, missed schedule, sustained API errors, DB connectivity/pool exhaustion and failed deployments.

## 9. Implementation plan and deliverables

Work in these phases; continue through all safe phases without stopping after the audit:

**Phase A — Inventory and gap register**
- Capture existing vs missing capabilities with evidence.
- Prioritize P0 security/release blockers, P1 delivery reliability, P2 developer experience, P3 optional enhancements.
- Identify settings requiring a human admin and secrets that must be configured externally.

**Phase B — Safe repo-level automation**
- Add/update labeler config and workflow, PR templates, title validation if needed, CODEOWNERS only when owners are verified.
- Improve CI reliability, action pinning, cache, summaries, failure artifacts and security scanning.
- Add release workflow/config only after selecting and validating one strategy.
- Add Docker/Compose only if the architecture evidence justifies it.

**Phase C — Documentation and skills**
- Update `AGENTS.md` only if routing changes.
- Update `.agents/skills/devops-vercel/SKILL.md` and `SKILL.ar.md` together.
- Update `docs/agents/skills-catalog.md` and `docs/agents/skill-improvements.md`.
- Add/update operational runbooks and release procedures.
- Keep English and Arabic skill content aligned.

**Phase D — Verification**
- Validate YAML syntax and GitHub Actions expressions.
- Verify pinned SHAs and label config against actual paths/labels.
- Run frozen install, type checks, lint/style, tests, PostgreSQL suites, build and E2E as relevant.
- Run release dry-run/idempotency checks without creating a real tag/release.
- Build and smoke-test Docker only if introduced.
- Inspect exact workflow runs for the branch/head commit.
- Confirm no secrets, generated artifacts or unrelated changes entered the PR.

**Phase E — PR handoff**
- Open a focused PR with clear summary, motivation, architecture decisions, risk, checks run, checks blocked and manual repository settings/secrets required.
- Do not merge, deploy, publish a tag/release or alter GitHub settings.
- Include a capability matrix and ordered follow-up tasks.

## 10. Definition of Done

- [ ] Existing workflows and provider-managed behavior are inventoried with evidence.
- [ ] PR auto-labeling works for actual repository paths and uses a consistent taxonomy.
- [ ] PR templates and title conventions are coherent with the release strategy.
- [ ] Required CI gates are explicit, fail closed, and verified on the exact head.
- [ ] Release/version/tag strategy is singular, idempotent and dry-run verified.
- [ ] Docker decision is evidence-based; if introduced, image build/runtime/security checks pass.
- [ ] Actions are pinned and workflow permissions are least privilege.
- [ ] Dependabot and security scanning are appropriately configured.
- [ ] Vercel deployment is not duplicated; preview/production boundaries are clear.
- [ ] Scheduled jobs are inventoried with auth, idempotency, retries and monitoring.
- [ ] Observability, backup, restore and incident runbooks have evidence-backed status.
- [ ] Skills and docs are synchronized in English and Arabic.
- [ ] A focused PR is open; no unapproved merge, production deploy, release or account setting change occurred.

**Final response must report:** PR URL, changed files, capability matrix, checks actually run with results, blocked items and why, manual settings/secrets required, and the next highest-priority task. Never inflate completion percentages or call unverified controls complete.
