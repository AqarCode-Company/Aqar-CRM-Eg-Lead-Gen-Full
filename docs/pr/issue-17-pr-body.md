# #17 — One end-to-end flow, with the database as the judge

Closes #17.

## What it does

`bun run test:e2e` (`e2e/journey.mjs`) drives one real user journey through the running product and
then asks PostgreSQL whether it happened:

1. sign in through the login form the product shows;
2. create a company in the browser, through the company dialog;
3. read that company's row out of PostgreSQL — it has to be there, written by the API the browser
   called;
4. move that record one stage on the Prospects screen, keyboard only: Enter, ArrowDown, Enter on the
   stage control;
5. poll the row until `current_stage_code` differs from the value it had before the move;
6. check the screen now shows what the row holds.

Step 5 is the point. A test that stops at "the screen shows the new stage" proves the optimistic
update, not the product: the write can fail, the request can be dropped, or the API can answer from a
cache, and the screen still looks right.

## What it printed

```
$ node e2e/journey.mjs
ok   sign in through the login form — main#crm-main is on screen
ok   create the company in the browser — عميل اختبار 1797625412068
ok   the company row exists in PostgreSQL — id=8624047e-7c66-41f7-8382-a03f3dc0346b stage=new
ok   move the record one stage in the browser — keyboard only: Enter, ArrowDown, Enter
ok   the new stage is in PostgreSQL — new -> contacted
ok   the screen shows the stage the database holds — control reads "رد"
```

Run against the local rig (`scripts/rig-up.sh`: Postgres, schema and migrations, the Firebase Auth
emulator, one verified user, a seeded throwaway workspace, the app on :3000). Two consecutive runs
passed; each creates its own company, named with a timestamp, so a run never collides with an earlier
one.

## Where it runs, and why not on every pull request

`.github/workflows/e2e.yml`: nightly at 02:00 and on demand (`workflow_dispatch`). Not on every pull
request, because it needs the whole stack — Postgres, the Auth emulator, the Express server and a real
Chrome — which is minutes and a machine image rather than seconds and a test runner. The pull-request
gate in `ci.yml` is unchanged: type-check, rules lint, the unit and contract suites, fifteen PostgreSQL
integration suites against a disposable database, `assert-db-suites` so a skipped database suite fails
the job, the style guard and the production build.

## The rig fix this needed

`scripts/rig-up.sh` never exported `VITE_FIREBASE_APP_ID`, and `src/firebase/config.ts` throws
"Firebase Auth is not configured" without it. The script printed "Rig is up" while the app served an
empty page, so nothing that drives the running app could work from a clean checkout. Fixed in its own
commit on its own branch, verified by killing the app, deleting `/tmp/rig.env`, running the script
from nothing and loading the page in a real browser: the login form renders, heading
"تسجيل الدخول إلى AqarCode CRM", no page errors.

## What this adds to the coverage the repository already had

The issue asks for API integration tests and browser E2E tests. The API side was already there and
already runs on every pull request against a real disposable database — fifteen integration suites
covering token authentication, workspace isolation through token scopes, pagination and cursors,
rate limits, channel feeds, proposals and jobs, with `scripts/assert-db-suites.mjs` failing the job if
they skip. What was missing was the one flow a client would recognise: a record created in the UI, moved
through its stages, and proven to be in the database.

## What it does not cover, deliberately

- One journey, not a matrix. The browser-level negatives (expired tokens, cross-workspace ids) are
  covered where they belong: at the API, in the integration suites, where they can be asserted
  precisely and run on every pull request.
- No screenshots on failure yet. The report is a JSON list of steps with the failing step named, which
  is what a nightly failure needs to be actionable; a screenshot harness already exists in
  `scripts/a11y/audit.mjs` if the failure reports turn out to need pictures.
