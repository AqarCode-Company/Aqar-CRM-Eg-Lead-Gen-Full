# Deployment fallback to Cloudflare

- **Status:** Prepared, not enabled. The workflow exists in the repository and does nothing until
  `VERCEL_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set as repository secrets.
  Set `VERCEL_PROJECT_ID` and the six `VITE_FIREBASE_*` web configuration values as repository
  variables; set `VERCEL_TEAM_ID` too for a team-owned Vercel project. Until every required value is
  present, preflight posts a notice naming what is missing and skips - it does not fail or publish
  an unusable client.
- **Audience:** DevOps, Release Engineers

## What it does, and what it does not

Vercel stays primary. On a push to `main`, `.github/workflows/deploy-fallback.yml` reads the Vercel
deployment for that commit and asks one question: did Vercel refuse it because of its deployment
limit? If yes, it builds and deploys the same commit to Cloudflare. If no, it does nothing.

This is deployment fallback, not runtime failover. There is no DNS change, no traffic switching and
no health check. When Vercel deploys successfully, Cloudflare is not involved at all.

## Three states, not two

| State | What happens |
| --- | --- |
| Not configured | The preflight job finds a missing credential, project ID, or Firebase web variable, posts a notice naming it, and skips the rest. An unset setting is a decision nobody has made yet, not a broken pipeline. |
| Configured, healthy | The decision runs. Usually it decides `stop`, and nothing is deployed. |
| Configured, unreadable | The Vercel API cannot be read with the token that exists. That fails loudly: the token was working once, so this is a real breakage and must not be mistaken for "Vercel is fine". |

## Ordering, and why a concurrency group is not enough

The concurrency group is `deploy-fallback`, with no commit in it, so runs for the same deployment
target serialise instead of overlapping. That alone does not stop a stale deploy: a group makes runs
take turns, it does not stop an older run from reaching its decision after a newer commit has landed
and then deploying the older commit over it.

The deploy job checks `main` before the build and again immediately before publishing, refusing
a stale commit at either point. The second check catches a push that lands while dependencies or
the client are building. At that same publish boundary, it reads Vercel again so a newer successful
deployment for the same commit cancels the fallback decision. Each refusal is logged as a deliberate
skip. `cancel-in-progress` stays `false` so a burst of pushes cannot cancel the run for the commit
that owns the deployment.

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

## Firebase client configuration

The Cloudflare build receives the same six `VITE_FIREBASE_*` values as the production Vite client.
They are public Firebase web-app configuration, so store them as repository variables, not secrets.
The preflight requires all six and the build step injects them into the client bundle. Worker runtime
secrets cannot configure Firebase values that Vite embeds at build time.

## Tests

`tests/deploy-fallback.test.ts` covers the three cases that matter - success does nothing, a
rate-limit failure deploys, a genuine build failure stops and reports - plus the edges: a failure
carrying both kinds of text, a failure with no text, a cancelled deployment, a deployment still
running, an unrelated failure, the several wordings of the limit message, and the API read with a
fake `fetch`.

## Still open

- The workflow triggers on every push to `main` and polls Vercel, so it spends a runner minute on
  each push even when Vercel is healthy (a few seconds of it when it is not configured, for the
  preflight alone). A `workflow_run` trigger on the Vercel check would avoid that, but it depends on
  the check name Vercel publishes for this repository.
- A re-run of the workflow still deploys the same commit again if it is still the head of `main`.
  The deploy is idempotent for the same source, but it does spend a Cloudflare build.
- The Worker runtime still needs its server-side secrets and bindings configured in Cloudflare;
  the GitHub secrets above authorize deployment and do not supply runtime values. `wrangler.jsonc`
  sets `keep_vars: true` so plain-text variables already configured in the dashboard survive a
  Wrangler deployment. Wrangler preserves secrets across deployments. Confirm the live Worker has
  the required runtime configuration before enabling the fallback.
- GitHub and Cloudflare do not share an atomic lock for `main`. The final SHA check is immediately
  before the publish step and narrows the race, but a new push can still land in the tiny interval
  between that check and Cloudflare accepting the deployment.
