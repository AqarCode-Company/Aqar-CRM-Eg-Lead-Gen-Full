# Skill Improvement Log

This log records durable, evidence-backed changes to project-local Agent Skills.

## 2026-12-20

- Expanded `devops-vercel` in English and Arabic after the user identified missing lifecycle automation beyond basic CI/CD: PR auto-labeling, release orchestration, semantic versioning, annotated Git tags, Docker/OCI decision-making, supply-chain security, scheduled-job reliability, observability, backups and disaster recovery.
- Evidence reviewed: `.github/workflows/ci.yml` already gates PRs/main with frozen Bun install, client/server typechecks, Firebase rules lint, PostgreSQL migrations, tenant-integrity audit, tenant-boundary tests, unit/contract/integration tests, style validation and production build; `.github/workflows/e2e.yml` runs scheduled/manual E2E; `.github/dependabot.yml` updates Bun and GitHub Actions weekly; `vercel.json` owns Vercel cron schedules and Git deployment branch mapping; `package.json` confirms Bun/React/Vite/Express stack and operational scripts.
- Verified gaps at time of review: no `.github/labeler.yml`, no auto-labeler workflow and no dedicated release workflow were found at the inspected paths. Docker was not found in the inspected root/config paths and is not assumed necessary because Vercel is the current production deployment path. A complete recursive file inventory and repository settings inspection remain part of the follow-up audit.
- Added a repository-specific DevOps automation execution prompt under `docs/agents/prompts/` so future agents perform inventory, implementation, validation and PR handoff instead of stopping at recommendations.
