# One journey, end to end

`pnpm run test:e2e` (`e2e/journey.mjs`) drives one real user journey through the running product and
then asks the database whether it happened:

1. sign in through the login form the product shows;
2. create a company in the browser, through the company dialog;
3. read that company's row out of PostgreSQL - it has to be there, written by the API the browser
   called;
4. move that record one stage on the Prospects screen, with the keyboard only (Enter, ArrowDown,
   Enter on the stage control);
5. poll the row until `current_stage_code` differs from the value the row had before the move;
6. check the screen now shows what the row holds.

The last two steps are the point. A test that stops at "the screen shows the new stage" proves the
optimistic update, not the product: the write can fail, the request can be dropped, or the API can
answer from a cache, and the screen still looks right.

```
$ node e2e/journey.mjs
ok   sign in through the login form — main#crm-main is on screen
ok   create the company in the browser — عميل اختبار 1797625400460
ok   the company row exists in PostgreSQL — id=39f258ff-9f0a-4753-89c5-e429888a891b stage=new
ok   move the record one stage in the browser — keyboard only: Enter, ArrowDown, Enter
ok   the new stage is in PostgreSQL — new -> contacted
ok   the screen shows the stage the database holds — control reads "رد"
```

It exits non-zero on any failed step and prints the same list as JSON, so a CI job fails loudly
rather than quietly.

## Where it runs

`.github/workflows/e2e.yml`, nightly at 02:00 and on demand (`workflow_dispatch`), not on every pull
request. It needs the whole stack - Postgres, the Firebase Auth emulator, the Express server and a
real Chrome - which is minutes and a browser rather than seconds and a test runner. The unit,
contract and PostgreSQL integration suites still gate every pull request in `ci.yml`.

Run it before a release, or locally against the rig:

```bash
scripts/rig-up.sh
. /tmp/rig.env
pnpm run test:e2e
```

It creates one company per run, named with a timestamp, so a run never collides with an earlier one
and the rig database is throwaway.
