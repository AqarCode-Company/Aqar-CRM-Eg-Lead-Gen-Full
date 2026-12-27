---
name: load-testing
description: Prove the latency budget and the capacity model with k6 against the seeded rig - the five test types and the question each answers, the criterion fixed before the run, the committed harness in tests/load/, the exact command, and the comparison to the last run.
---
# Load testing

## Purpose and scope

Owns the run that produces the number: which test type answers which question, the pass/fail criterion decided before the first request, the committed k6 harness for the three critical journeys, the command that runs it against the seeded rig, and the record a run leaves so the next one is a comparison rather than an opinion. It does not own the numbers being checked, which are the budget in `performance-and-capacity`; it does not own the plan a slow run points at, which is `database-performance`; it does not own the metric and the alert, which are `observability`; and it does not own the browser-side measurement, which is `performance-and-seo`.

The harness is in the tree, not in this file. `tests/load/` holds the scripts, `tests/load/run.sh` runs them, and `tests/load/report.mjs` compares the result to the last run. This skill says how to use them and what a result means.

## When to activate

- Before a launch, a pilot or a sales demo that makes a claim about how many users the product holds.
- After a change to a hot path: the dashboard read, the competitor search, the quote and proposal reads.
- After a change to the pool, the driver, the platform limits, a migration that adds an index, or a query rewrite.
- When a budget in `performance-and-capacity` is being set or replaced.
- When a p95 moves and you need to know whether it is the change or the environment.

Not for: a single slow screen (read the histogram first), a browser metric (`performance-and-seo`), or a database plan (`database-performance`).

## Current state

- **No k6 run has been executed in this repository.** The harness below is new on 2026-12-22, so there is no baseline in `tests/load/baselines/` and no measured column in the budget table. Every number that a run would produce is still unmeasured, and the documents say so.
- **The rig is the environment.** `scripts/rig-up.sh` starts Postgres on 55432, the schema and migrations, the Firebase Auth emulator on 9099, one verified user, a seeded workspace and the app on 3000. It is disposable and it is local.
- **The rig reproduces the constraint that matters.** `tsx server.ts` runs one Express process with the same `getPool` and `max: 4` the deployed adapter uses, so a local run meets the same four-connection ceiling the platform imposes. What it does not reproduce is a Vercel cold start and the emulator's token check is faster than Google's, so absolute numbers from the rig are optimistic and the comparison between two runs is what transfers.
- **k6 is not a dependency of this repository.** Installing a load generator into the application's dependency tree would make `pnpm install` heavier for everyone and would put a supply-chain surface into the build. `tests/load/run.sh` refuses to run without k6 and prints how to get it.
- **The journeys are the three the product is sold on**: the dashboard read (`dashboard`), the competitor search (`competitors-page`), and the quote and proposal reads (`website-pricing-public`, `website-pricing-admin`, `companies-page`).

## The five test types

Each type answers one question. Running the wrong one answers nothing, and running all five every time is a way to spend an afternoon learning what a smoke test would have said in a minute.

| Type | The question it answers | Shape | Pass criterion | Run it when |
| --- | --- | --- | --- | --- |
| Smoke | Does the harness work against this environment at all, and does each journey still answer? | 1 VU, all three journeys, bodies kept | Every check passes, every status 200, latency sane | Before every other type, and after any change to the rig or the seed |
| Load | Does the product meet its budget at expected peak? | Ramp to `VUS`, hold, ramp down | Every class threshold passes at the held load | Before a launch, and after a change to a hot path |
| Stress | Where does it break, and what breaks first? | Step past peak: 1×, 2×, 4× | The run aborts on the error ceiling; the last stage that held is the answer | When the capacity model's ceiling needs testing rather than arithmetic |
| Soak | What degrades over time: a leak, a pool that never returns a connection, a token that expires? | 70% of peak, held for hours | No latency drift across the hold, no error growth, no memory climb | Before a long-running pilot, and after any change to connection handling |
| Spike | Does it survive a sudden burst, and how fast does it recover? | 1 → 10× peak in ten seconds, hold, drop | Errors bounded during the burst, latency back to budget after it | Before a campaign, a demo day, or any traffic that arrives at once |

A stress test's pass criterion is not a latency number. It is "the run stopped at stage N and the resource that stopped it was X", and a stress run that never breaks is a run that did not go far enough.

## Required investigation

1. Which question are you asking? Write it down before the run, in one sentence. If it is two questions, that is two runs.
2. Which journey answers it, and is that journey's script the one you are about to run? `tests/load/journeys/` holds three; a fourth journey needs a script before it needs a budget.
3. What is the criterion, numerically? The thresholds are in `tests/load/lib/thresholds.js` and come from the budget table; if the run needs a different number, the budget changes first, not the threshold.
4. Is the rig up and seeded? `scripts/rig-up.sh`, then `. /tmp/rig.env`. The smoke run proves it.
5. What was the last run of this shape, and what did it measure? `tests/load/baselines/<journey>.json`. A run with no baseline produces a number nobody can read.
6. What is the environment: warm or cold, one instance or several, the emulator or Google? Say which, because it changes what the number means.

## Engineering principles

- **One question, one criterion, decided before the run.** A criterion chosen after seeing the numbers is a description of what happened, not a test.
- **Never production.** The run spends capacity, writes rows and pages whoever is on call. `tests/load/lib/session.js` refuses a non-loopback target unless `ALLOW_REMOTE=1` is set deliberately, and even then only for a disposable environment the operator owns.
- **A run without thresholds is traffic.** `check()` logs and does not fail; only a threshold changes the exit code, and only a failing exit code gates anything.
- **The shape is part of the result.** Peak VUs, think time, duration and test type are recorded with the numbers, because a p95 with no shape cannot be compared to anything.
- **Compare like with like.** A smoke run is not comparable to a load baseline, and a run at 20 VUs is not comparable to one at 200. `tests/load/report.mjs` refuses both comparisons rather than printing a misleading percentage.
- **Seed before, not during.** Data written inside the measured window is data the run is measuring itself writing. The journeys seed in `setup()`, through the app's own write action, with deterministic ids so a second run does not grow the table.
- **The client is not the system under test.** Think time, discarded response bodies and one generator process are what keep the load generator from being the bottleneck it reports.

## Implementation guidelines

### The command

```bash
scripts/rig-up.sh          # Postgres, schema, migrations, auth emulator, seeded user, app on :3000
. /tmp/rig.env

tests/load/run.sh smoke                     # 1 VU through all three journeys; do this first
tests/load/run.sh dashboard-read load       # ramp to 20 VUs, hold 10 minutes, ramp down
tests/load/run.sh competitor-search load
tests/load/run.sh proposal-quote load
tests/load/run.sh dashboard-read stress
tests/load/run.sh dashboard-read soak
tests/load/run.sh dashboard-read spike
```

The shape comes from the environment, so nothing is edited to change a run:

```bash
VUS=50 DURATION=15m THINK_SECONDS=20 tests/load/run.sh dashboard-read load
TEST_TYPE=stress VUS=20 k6 run tests/load/journeys/dashboard-read.js
```

`tests/load/run.sh` writes the run to `tests/load/results/` and then calls `tests/load/report.mjs`, which
compares it to `tests/load/baselines/<journey>.json` and exits non-zero on a regression. A scripted run
therefore fails on "worse than last time" and not only on "slower than the budget".

### What the harness contains

| File | What it is for |
| --- | --- |
| `tests/load/lib/session.js` | The target guard, sign-in against the auth emulator, token refresh for a soak, the action call, and the competitor seed |
| `tests/load/lib/shape.js` | The five test types as k6 scenarios, and the shared options |
| `tests/load/lib/thresholds.js` | The budget as threshold expressions, tagged per journey |
| `tests/load/lib/summary.js` | The run record and the table printed at the end |
| `tests/load/journeys/dashboard-read.js` | The dashboard read, one action |
| `tests/load/journeys/competitor-search.js` | The competitor search, seeded in `setup()` |
| `tests/load/journeys/proposal-quote.js` | The catalogue, the plan and the company the proposal is for |
| `tests/load/smoke.js` | All three journeys at one VU, with the response shape asserted |
| `tests/load/report.mjs` | Comparison to the baseline, with the regression rules |
| `tests/load/run.sh` | The command, the shape, and the comparison in one step |

Adding a journey means adding one file under `tests/load/journeys/` that imports `baseOptions`,
`thresholdsFor`, `handleSummaryFor` and the session helpers. If the journey needs data, seed it in
`setup()` through `/api/db/write`, the way `seedCompetitors` does, so the run does not depend on
somebody having clicked through the app first.

### The criterion, in the harness

The numbers are in `tests/load/lib/thresholds.js`, and they are the budget table from
`performance-and-capacity`. Every threshold is tagged with the journey it belongs to, so the sign-in
request and the seed writes do not count against a journey's budget:

```js
'http_req_duration{journey:dashboard-read}': ['p(50)<250', 'p(95)<800', 'p(99)<1500'],
'http_req_failed{journey:dashboard-read}':   ['rate<0.005'],
checks: ['rate>0.99'],
```

Three things about that block are load-bearing. `check()` on its own only logs, so the `checks`
threshold is what makes a wrong answer fail the run. `abortOnFail` on the error rate stops a stress
or spike run once the ceiling is passed, so the breaking point is the last stage that held. And a
tagged threshold does not apply to untagged traffic, which is why every request in the harness
carries its journey tag.

### What a run produces

k6 calls `handleSummary` once at the end. The harness turns that into two things.

On stdout, the table a person reads:

```
journey   dashboard-read  (load against http://127.0.0.1:3000)
shape     peak 20 VUs, think time 20s
requests  1420   iterations 1420
latency   p50 190 ms   p95 610 ms   p99 980 ms   max 2100 ms
errors    0.000%

thresholds
  pass  http_req_duration{journey:dashboard-read} p(95)<800
  pass  http_req_failed{journey:dashboard-read} rate<0.005
  pass  checks rate>0.99

result    passed
```

In `tests/load/results/load-dashboard-read.json`, the record a later run is compared to: the journey,
the test type, the target, the shape, the measured percentiles and error rate, every threshold
verdict, and a `passed` flag. No response body, no token, nothing about a customer.

The exit code is the gate. k6 exits non-zero when any threshold fails; `tests/load/report.mjs` exits
non-zero when the tail regressed against the baseline or the error rate rose. Both together are what
a CI step or a pre-launch checklist should run.

### Comparing to the last run

```bash
node tests/load/report.mjs --journey dashboard-read            # newest run against the baseline
node tests/load/report.mjs --journey dashboard-read --write    # adopt this run as the baseline
```

It prints each percentile as `before → after (change)`, and fails on:

- a p95 or p99 more than `REGRESSION_PCT` percent worse (default 10);
- any rise in the error rate, however small;
- a failed threshold in the run itself.

It refuses to compare across test types or across different peak VU counts, because those
percentages mean nothing. Adopt a new baseline deliberately with `--write`, in the change that
explains why the shape changed.

**A baseline is a committed artefact.** `tests/load/baselines/<journey>.json` is the last accepted run
of each shape, and the first run of a journey creates it. The run records under `tests/load/results/`
are gitignored: they are working output, and a repository full of every run is a repository nobody
reads.

### The first run, and what it settles

There is no baseline yet, so the first `load` run of each journey does two jobs: it measures, and it
becomes the baseline. It also settles the two open inputs in the capacity worksheet that arithmetic
cannot: the request duration `D` per journey, and how many instances one process represents. Fill
`docs/engineering/performance-budgets.md`'s measured column and `docs/engineering/capacity-model.md`'s
`D` from that run, in the same change, with the run's path recorded next to the numbers.

## Anti-patterns

- Running a load test before the smoke run, and spending the first ten minutes debugging the harness.
- A run with no threshold, reported as a result.
- Raising a threshold so a run passes.
- Comparing a smoke run to a load baseline, or 20 VUs to 200.
- Load-testing production, or a shared staging environment somebody else is using.
- Seeding inside the measured window.
- Zero think time, then reading the resulting request rate as a user count.
- Reporting a p95 with no shape attached.
- Treating the rig's absolute numbers as production's, when the token check is an emulator and no cold start was paid.

## Security considerations

- **A load test is traffic against a real system, and it is the one action here that can take a service down.** The target guard in `tests/load/lib/session.js` is a safety control, not a convenience: it fails before the first request when the target is not loopback, and `ALLOW_REMOTE=1` is an explicit, deliberate act.
- **A run writes rows.** The seed uses deterministic ids so it is repeatable, and it writes to the rig's throwaway database. Never seed a workspace that holds real data, and never point `DATABASE_URL` at a hosted database for a run.
- **A run record is committed.** It must never contain a token, an email, a workspace id or a customer value. `tests/load/lib/summary.js` records metrics and the target URL only.
- **Credentials come from the environment, never from a file in the tree.** The rig's password is a throwaway local value that `scripts/rig-up.sh` prints; a real environment's credentials do not belong in a k6 script, an env file in the repo, or a run record.
- **The load itself is a denial-of-service you are performing on purpose.** Keep it to an environment you own, keep the shape to what the question needs, and stop the run when the error ceiling is passed.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| The harness works | A smoke run that passed, with its record path |
| A journey meets its budget | A load run whose thresholds passed, with the record path and the shape |
| A change did not regress | `tests/load/report.mjs` exit 0 against the baseline, with the printed deltas |
| The ceiling is where the model says | A stress run that aborted at a named stage, and the resource that stopped it |
| Nothing degrades over time | A soak run with flat p95 across the hold and no error growth |

- `node --check` passes on every file under `tests/load/`; a syntax error in a journey is a run that fails at the worst moment.
- `tests/load/report.mjs` is proved by running it against a record: a clean comparison exits 0, a regressed one exits 1 and names the percentile.
- Say which runs happened, on which commit, with which shape, and which numbers are still unmeasured.

## Definition of done

- [ ] The question the run answers was written down before the run, in one sentence.
- [ ] The criterion is in `tests/load/lib/thresholds.js` and matches the budget table.
- [ ] The smoke run passed on this environment before any other type ran.
- [ ] The run's record is in `tests/load/results/` and the comparison to the baseline is quoted, with the deltas.
- [ ] The shape (type, peak VUs, think time, duration) is recorded next to every number.
- [ ] A regression was either absent or reported as one, and no threshold was moved to make it pass.
- [ ] Any input the run settles is written into `docs/engineering/performance-budgets.md` or `docs/engineering/capacity-model.md` in the same change.
- [ ] The run never touched production, and the target it did touch is named.

## External references

Opened on 2026-12-22.

- Thresholds, `abortOnFail`, `delayAbortEval`, tagged sub-metrics and the fact that `checks` do not affect the exit status: [Grafana k6, thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/).
- The five test types and the shape of each, which the table above adapts to this product: [Grafana k6, load test types](https://grafana.com/docs/k6/latest/testing-guides/test-types/).
- Scenarios and executors, which is how `tests/load/lib/shape.js` builds the five shapes: [Grafana k6, scenarios](https://grafana.com/docs/k6/latest/using-k6/scenarios/).
- The per-type question, duration and pass-criterion structure in the table above is adapted from [jpeetz performance-testing](https://www.skills.sh/jpeetz/agent-skills/performance-testing), narrowed to the five types this product needs.

## Related skills

`performance-and-capacity` for the budget and the capacity model this run fills, `database-performance` for the plan a slow run points at, `observability` for the metrics a run is read against, `testing-quality` for the other layers of evidence, `devops-vercel` for what the deployed platform adds that the rig does not.
