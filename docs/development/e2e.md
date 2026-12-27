# Browser journeys

`pnpm run test:e2e` runs the Playwright journeys and visual baselines of the seven applications, against
the real Next.js runtime, the API, a disposable PostgreSQL and the Firebase Auth emulator. What each
spec proves, how the runs are kept deterministic and how a baseline is changed are in
[the harness README](../../e2e/next/README.md).

A writing journey ends in the database. A test that stops at "the screen shows the new stage" proves
the optimistic update, not the product: the write can fail, or the request can be dropped, and the
screen still looks right.

## Where it runs

`.github/workflows/e2e.yml` runs it on a pull request that touches its paths, nightly at 02:00, and on
demand. Locally:

```bash
scripts/rig-up.sh          # PostgreSQL, schema, Auth emulator, seeded workspace, API
. /tmp/rig.env
pnpm run test:e2e          # every spec
pnpm run test:e2e research # one spec, by name
```

The rig's database is throwaway, and the harness starts the applications under test itself.
