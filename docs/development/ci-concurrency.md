# What runs when, and what cancels what

Two workflows gate a change: `ci.yml` (the gate) and `codeql.yml` (the security scan). Both run on
a pull request and on a push to `main`, and both use a concurrency group to decide which runs
cancel each other.

## The rule

| Event | Group | Cancels a superseded run? |
| --- | --- | --- |
| `pull_request` | `ci-CI-pull_request-<ref>` | Yes |
| `push` to `main` | `ci-CI-push-<ref>` | No, it queues |

The event name is part of the group, so the two never share one, and `cancel-in-progress` is
`${{ github.event_name == 'pull_request' }}`.

## Why the split

On a pull request, a newer push supersedes the older run. The older run can never be the verdict
for the current head, so cancelling it saves a queue slot and loses nothing.

On `main` it is the opposite. Merges land in batches, each merge starts a run, and a run cancelled
by the next merge leaves that head with no verdict at all. "Main is green" then depends on someone
noticing the cancellation and re-running it by hand, which is exactly the kind of quiet gap a gate
exists to remove. So main's runs queue: each head keeps its own run, and the newest verdict is a
verdict for the newest commit.

`tests/ci-full-gate.test.ts` pins both halves for both workflows. If a future change drops the event
name from the group, or puts `cancel-in-progress` back to a blanket `true`, that test fails.
