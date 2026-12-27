# Load testing: the run log

The harness is in [`tests/load/`](../../tests/load), the procedure is in
[`.agents/skills/load-testing/SKILL.md`](../../.agents/skills/load-testing/SKILL.md), and the numbers
it checks are in
[`.agents/skills/performance-and-capacity/SKILL.md`](../../.agents/skills/performance-and-capacity/SKILL.md).
This page keeps the record of what was run and what it changed.

## Runs

| Date | Journey | Type | Peak VUs | Think time | p95 | p99 | Errors | Result | Record |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| - | - | - | - | - | - | - | - | not run | - |

No run has been executed. The first `load` run of each journey fills a row, creates the baseline in
`tests/load/baselines/`, and settles the measured column in
[performance-budgets.md](performance-budgets.md).

## What the rig reproduces, and what it does not

| The rig | The deployed platform |
| --- | --- |
| One Express process with `getPool` and `max: 4`, so the four-connection ceiling is real | Several instances, each with its own four connections; the ceiling is per instance, not per service |
| Node's event loop handling concurrent requests in that one process | Fluid compute running several invocations in one instance, which shares the same four connections |
| The Firebase Auth emulator answering `accounts:lookup` on loopback | Google's Identity Toolkit over the network, slower and with its own failure modes |
| No cold start: the process is already warm | A cold instance pays module initialisation and its first connection |
| A seeded workspace of a few dozen rows | A tenant with thousands, where the OFFSET and non-sargable paths cost what they actually cost |

The consequence is stated once and then applied everywhere: a rig number is optimistic in absolute
terms, and a comparison between two runs on the same rig is what transfers. A capacity claim that
needs production's cold-start cost or production's row counts cannot come from the rig, and the
document that makes the claim says so.

## Reading a result

A run produces three things, and all three are needed before the run means anything:

1. **The threshold verdicts.** Any failure is a failed run, whatever the percentiles say.
2. **The percentiles with the shape attached.** A p95 without peak VUs, think time and test type is
   a number about nothing.
3. **The comparison to the baseline.** `node tests/load/report.mjs --journey <journey>` prints each
   percentile as `before → after (change)` and fails on a p95 or p99 more than 10% worse, on any rise
   in the error rate, and on a failed threshold.

A run that passes its thresholds but regresses against the baseline is a regression: the budget is
the floor, and the baseline is the trend.

## Baselines

`tests/load/baselines/<journey>.json` holds the last accepted run of each journey and shape. It is
committed, so a reviewer can see what "before" meant. Adopt a new baseline with
`node tests/load/report.mjs --journey <journey> --write`, in the change that explains why the shape
changed.

The per-run records under `tests/load/results/` are gitignored working output.

## Adding a journey

A journey needs a script before it needs a budget. Add one file under `tests/load/journeys/` that
imports `baseOptions`, `thresholdsFor`, `handleSummaryFor` and the session helpers, tag every request
with the journey, and seed any data it needs in `setup()` through `/api/db/write`. Then add the
journey to `tests/load/run.sh` and a row to the tables above and in the budget record.

## Related documents

- [Performance budgets](performance-budgets.md): the budget each run is measured against.
- [Capacity model](capacity-model.md): the sheet a run fills.
- [`docs/development/dev-rig.md`](../development/dev-rig.md): the local environment the runs use.
