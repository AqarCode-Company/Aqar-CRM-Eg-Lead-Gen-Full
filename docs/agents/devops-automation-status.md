# DevOps automation inventory

Review date: 2026-12-20. This is a repository-level snapshot, not proof that every workflow ran successfully.

| Capability | Current evidence | Status | Next action |
|---|---|---|---|
| PR and main CI | `.github/workflows/ci.yml` contains the repository validation pipeline. | Configured; exact current-head run must be checked per PR. | Keep exact-head CI as the merge gate and retain failure artifacts. |
| Browser/E2E | `.github/workflows/e2e.yml` and `scripts/a11y/audit.mjs` exist; PR #158 currently has a browser-audit bootstrap failure. | Partial; browser evidence is blocked for that PR. | Repair the authenticated audit path, inspect exact-run logs/artifacts, then resume the layout checklist. |
| Dependency updates | `.github/dependabot.yml` exists for Bun and GitHub Actions. | Configured; update PRs still require review. | Keep grouped updates and avoid blind auto-merge. |
| PR path labels | This PR adds `.github/labeler.yml` and a pinned, base-only `pull_request_target` workflow. | Implemented in this branch; first run is only possible after merge because the workflow uses the trusted base revision. | After merge, verify labels on representative PR paths. |
| PR template | Existing template had only generic project impact and verification prompts. | Expanded in this branch with risk, data, rollout/rollback, security, accessibility, release-note and evidence prompts. | Review actual use after the next feature PR. |
| Releases and tags | No GitHub releases or Git tags were found in the current repository API snapshot. `package.json` is `0.0.0`; no release workflow exists in `.github/workflows`. Recent commit messages are mostly Conventional Commit shaped, but title enforcement is absent. | Not configured. | Stage release-please after agreeing the first application version and ensuring release PRs receive CI. Use one GitHub Release/tag strategy; never publish to npm. No real tag/release is created in this PR. |
| Docker/OCI | Vercel is the production deployment path. The local rig and disposable PostgreSQL/auth setup already exist in scripts and CI. No container deployment target was identified in inspected repository configuration. | Intentionally not added for this audit. | Revisit only for an approved self-hosted/alternate-hosting target or a measured local test-parity gap. |
| Supply-chain scans | Workflows use pinned Actions in the inspected CI files; Dependabot is configured. No dedicated CodeQL or dependency-review workflow is present in the workflow directory. GitHub account security settings were not inspectable through the connected API. | Partial/unknown. | Evaluate repository plan/support and enable supported scans without exposing secrets to PR code. |
| Vercel deployment | `vercel.json` controls Vercel Git deployment and scheduled routes. | Provider-managed configuration exists; deployment quota failures are external to CI. | Keep one deployment source and add smoke checks only when they can run without production customer data. |
| Backup and recovery | `scripts/backup-restore-drill.mjs` and package scripts exist. | Tooling exists; no restore drill is claimed from this review. | Record isolated drill evidence, retention, and RPO/RTO with the operations owner. |

## Label behavior

The labeler maps changed paths to `frontend`, `backend`, `database`, `security`, `tests`, `documentation`, `devops`, `accessibility`, `performance`, `integrations`, and `release`. Existing manual labels are preserved. The workflow runs on `pull_request_target` because it needs label-write permissions for fork PRs; it uses only a SHA-pinned action and the base branch configuration, and never checks out or runs PR code.

## Release decision still required

The repository does not yet declare an application release baseline. Do not infer one from `package.json`'s `0.0.0` placeholder. Before enabling an automated release workflow, choose the first semver version and a token model that allows release PR CI to run. The release workflow must create a GitHub Release and immutable annotated version tag only from a verified, protected main commit; it must not publish the web app to npm or deploy production.

## Docker decision

Docker is conditional. Do not add Dockerfiles or Compose merely to satisfy a checklist. A documented self-hosting/OCI consumer or a verified local setup gap that Compose solves would reopen this decision.
