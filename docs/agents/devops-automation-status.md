# DevOps automation inventory

Review date: 2026-12-20. This is a repository-level snapshot, not proof that every workflow ran successfully.

| Capability | Current evidence | Status | Next action |
|---|---|---|---|
| PR and main CI | `.github/workflows/ci.yml` contains the repository validation pipeline. | Configured; exact current-head run must be checked per PR. | Keep exact-head CI as the merge gate and retain failure artifacts. |
| Browser/E2E | `.github/workflows/e2e.yml` and `scripts/a11y/audit.mjs` exist; PR #158 currently has a browser-audit bootstrap failure. | Partial; browser evidence is blocked for that PR. | Repair the authenticated audit path, inspect exact-run logs/artifacts, then resume the layout checklist. |
| Dependency updates | `.github/dependabot.yml` exists for Bun and GitHub Actions. | Configured; update PRs still require review. | Keep grouped updates and avoid blind auto-merge. |
| PR path labels | `.github/labeler.yml` maps repository paths. The first `pull_request_target` attempts ended in `startup_failure` because GitHub's default public-repository policy blocks that event. The workflow now uses `pull_request` for same-repository PRs and skips fork PRs because their token is read-only. | Implemented for same-repository branches; fork PRs need manual labels. | Verify this fix on a new internal PR. If fork auto-labeling becomes necessary, an admin must allow `pull_request_target` or configure a scoped GitHub App token. |
| PR template | Existing template had only generic project impact and verification prompts. | Expanded in this branch with risk, data, rollout/rollback, security, accessibility, release-note and evidence prompts. | Review actual use after the next feature PR. |
| Releases and tags | No releases/tags existed at review time; `package.json` is a `0.0.0` placeholder. This PR adds `.github/workflows/release.yml`: manual dispatch from current `main`, strict `vMAJOR.MINOR.PATCH` validation, successful CI required for the exact main SHA, annotated Git tag, and generated draft GitHub Release. | Configured; not dispatched. | Maintainer chooses each version and publishes the draft after checking generated notes. No npm publish or production deploy. |
| Docker/OCI | Vercel is the production deployment path. The local rig and disposable PostgreSQL/auth setup already exist in scripts and CI. No container deployment target was identified in inspected repository configuration. | Intentionally not added for this audit. | Revisit only for an approved self-hosted/alternate-hosting target or a measured local test-parity gap. |
| Supply-chain scans | Adds `.github/workflows/codeql.yml` for JS/TS PR, main-push and weekly scans. A Bun full-lockfile audit trial found two high advisories in direct `xlsx@0.18.5` (Issue #164); the CI gate is deferred until that dependency is fixed. Dependency Review trial failed because repository Dependency Graph is disabled; its workflow was removed to avoid a permanently failing check. | CodeQL configured; full Bun audit and Dependency Review blocked by verified findings/settings. | Review CodeQL findings. Resolve Issue #164 before adding `bun audit --audit-level=high` as a merge gate. A repository admin must enable Dependency Graph before a Dependency Review workflow can be added; GitHub's supported ecosystem table does not list Bun, so `bun audit` remains the full-lockfile check. |
| Vercel deployment | `vercel.json` controls Vercel Git deployment and scheduled routes. | Provider-managed configuration exists; deployment quota failures are external to CI. | Keep one deployment source and add smoke checks only when they can run without production customer data. |
| Production migrations | `scripts/apply-migrations.mjs` now has a strictly read-only dry-run and transaction-scoped migration locks. `.github/workflows/db-migrations.yml` defaults to dry-run and requires a rotated `DATABASE_URL` secret plus typed `APPLY` for writes. | Code prepared; production state not inspected or changed. | Rotate the exposed DSN, store the replacement as an Actions secret, run dry-run, review the pending list and backup/forward-recovery plan, then deliberately dispatch apply. |
| Backup and recovery | `scripts/backup-restore-drill.mjs` and package scripts exist. | Tooling exists; no restore drill is claimed from this review. | Record isolated drill evidence, retention, and RPO/RTO with the operations owner. |

## Label behavior

The labeler maps changed paths to `frontend`, `backend`, `database`, `security`, `tests`, `documentation`, `devops`, `accessibility`, `performance`, `integrations`, and `release`. Existing manual labels are preserved. The workflow runs on `pull_request_target` because it needs label-write permissions for fork PRs; it uses only a SHA-pinned action and the base branch configuration, and never checks out or runs PR code.

## Release workflow guardrails

The workflow is deliberately manual and creates a draft release. The maintainer supplies the first version at dispatch time, so the repository's `0.0.0` placeholder is not treated as a baseline. It refuses non-main dispatches, stale main commits, missing successful CI for the exact SHA, invalid SemVer, and an existing tag. It creates an annotated tag and generated draft GitHub Release; publishing the draft remains a maintainer action. It does not publish to npm or deploy production.

## Docker decision

Docker is conditional. Do not add Dockerfiles or Compose merely to satisfy a checklist. A documented self-hosting/OCI consumer or a verified local setup gap that Compose solves would reopen this decision.
