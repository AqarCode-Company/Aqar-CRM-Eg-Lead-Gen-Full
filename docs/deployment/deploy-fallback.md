# Deployment fallback to Cloudflare

- **Status:** Prepared, not enabled. The workflow exists in the repository; it does nothing until
  `VERCEL_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set as repository secrets
  and `VERCEL_PROJECT_ID` (and `VERCEL_TEAM_ID`, for a team) as repository variables.
- **Audience:** DevOps, Release Engineers

## What it does, and what it does not

Vercel stays primary. On a push to `main`, `.github/workflows/deploy-fallback.yml` reads the Vercel
deployment for that commit and asks one question: did Vercel refuse it because of its deployment
limit? If yes, it builds and deploys the same commit to Cloudflare. If no, it does nothing.

This is deployment fallback, not runtime failover. There is no DNS change, no traffic switching and
no health check. When Vercel deploys successfully, Cloudflare is not involved at all.

## The rule

The decision lives in `scripts/deploy/fallback-decision.mjs`, not in the workflow, because the rule
is the risk. A fallback that fires on the wrong failure covers a broken build with a green deploy on
another host, which is worse than no fallback. In order:

1. Only a failed deployment can trigger a fallback. `READY` is silence; `CANCELED`, `QUEUED` and
   `BUILDING` are not failures.
2. A failure triggers the fallback only when its text matches Vercel's deployment-limit wording.
3. If any build-failure signal is present, no fallback - even when a limit phrase appears in the same
   text. A real defect outranks a quota.
4. If there is no failure text, no fallback. The run reports that it could not classify the failure
   rather than guessing.

Anything unclassified stops with a reason, and the workflow surfaces that reason as a warning.

## How the failure is read

`scripts/deploy/vercel-deployment.mjs` asks the Vercel API for deployments matching this commit
(`meta-githubCommitSha`) and reads `errorMessage`, `readyStateReason`, `errorCode` and `errorStep`.
`scripts/deploy/decide-fallback.mjs` polls until the deployment reaches a terminal state (default
fifteen minutes), then writes `action`, `notify` and `reason` as step outputs. It never deploys
anything itself.

If the Vercel API cannot be read at all, the step fails. An unreadable deployment is not a quota
failure, and the workflow must not deploy somewhere else to make the red go away.

## Tests

`tests/deploy-fallback.test.ts` covers the three cases that matter - success does nothing, a
rate-limit failure deploys, a genuine build failure stops and reports - plus the edges: a failure
carrying both kinds of text, a failure with no text, a cancelled deployment, a deployment still
running, an unrelated failure, the several wordings of the limit message, and the API read with a
fake `fetch`.

## Still open

- The workflow triggers on every push to `main` and polls Vercel, so it spends a runner minute on
  each push even when Vercel is healthy. A `workflow_run` trigger on the Vercel check would avoid
  that, but it depends on the check name Vercel publishes for this repository.
- Nothing prevents a second Cloudflare deploy of the same commit if the workflow is re-run. The
  deploy is idempotent for the same source, but it does spend a Cloudflare build.
- The Cloudflare side needs the Worker configuration from the Cloudflare deployment change; this
  workflow assumes `npx wrangler deploy` works from the repository root.
