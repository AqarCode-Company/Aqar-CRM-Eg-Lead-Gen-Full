# Gates that look green and aren't

Two failure modes cost real hours here. Neither is visible in a red check, which is the whole
problem: both look like nothing happened.

## A conflicted pull request produces no workflow runs at all

GitHub builds the `refs/pull/<n>/merge` commit for `pull_request` workflows. When the branch
conflicts with its base, that merge commit cannot be built, so **no `pull_request` workflow fires**.
Nothing is queued, nothing is cancelled, nothing is skipped: the checks list simply stays as it was.

The symptom is a push that appears to do nothing. A pull request whose head you just moved still
shows the previous head's runs, or none, and `mergeable_state` reads `dirty`.

What to do:

1. Read `mergeable_state` before concluding anything about CI. `dirty` means conflicting, not quiet.
2. Merge the base branch in (never rewrite a branch another person is pushing to), resolve, push.
3. Generated files - `docs/agents/skills-index.json` and `.md` - are the usual collision. Regenerate
   with `node scripts/generate-skills-index.mjs` rather than hand-merging the output.
4. Confirm the new head actually started runs before waiting on them.

## In this tree, the render gate protects identity-scoped data, not the state cleanup

A component that fetches under `useAuth` and keys its effect on `user?.uid` looks safe: the effect
re-runs when the identity changes. It is not safe on its own. Signing out and back in is not the only
path - a second account can sign in on the same browser without the session ever passing through a
signed-out frame, so `user` never becomes null and the cleanup in that branch never runs.

What actually protects the data is the **render gate**: `loading ? <LoadingState/> : error ? ... :
<the list>`. While the new account's fetch is in flight the old data is replaced, and on failure it
is replaced by an error state. That is why the views in `crm-sales` and `growth-operations` do not
leak even though their state is not cleared.

The failure is data rendered **outside** the gate. The reminders bell was exactly that: its three
counts and its badge rendered above the loading and error branches, so the previous account's numbers
sat beside the new account's email - and stayed there permanently if the new fetch failed.

So when auditing: ask whether the previous identity's data can *reach the screen*, not whether the
state is cleared. Where the data is legitimately outside a gate, key it to its owner
(`{ owner, snapshot }`, rendered only when `owner === uid`) as `WebsiteAddonsEditor` does with
`addonsOwnerUid`, and clear it on identity change as well. Keying alone makes a stale frame
impossible rather than unlikely.

## A red that isn't yours: the suite run from the wrong directory

Several tests in this repo scan paths relative to `process.cwd()` - `api/_lib/imports.test.ts`,
`api/_lib/dbActions.test.ts`, `api/_lib/socialTenancy.test.ts`, and the `packages/ui` tests that read
`packages/i18n/src/ar.json`. Run from inside the package (`cd api && npx vitest run`) they fail with
`ENOENT: no such file or directory, scandir 'api'`, which reads exactly like a broken import graph
and is nothing of the sort.

Run the suites from the repository root. If a handful of tests fail in a way that mentions a path
that plainly exists, check the working directory before reading the failure as a defect - and never
report one of these as a red without saying where you ran it.

## A merge that silently does not happen

The merge API rejects a short sha with `The sha parameter must be exactly 40 characters`. It is not a
no-op with a warning: the call returns an error, the pull request stays open, and a script that only
checks the HTTP status looks successful. Always take `head.sha` from the pull request and pass the
full forty characters, and confirm `main` actually moved afterwards rather than trusting the call.
