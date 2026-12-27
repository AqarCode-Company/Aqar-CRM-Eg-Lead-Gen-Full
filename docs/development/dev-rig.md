# The local screenshot rig

One command brings up a throwaway stack you can sign into and screenshot, with no hosted database and no
real account:

```bash
scripts/rig-up.sh          # start everything
scripts/rig-up.sh --reset  # wipe the local database first
```

It takes about two minutes the first time (it fetches a Postgres server from npm) and a few seconds after
that. When it finishes it prints the sign-in details:

```
api        http://127.0.0.1:3000
sign in    rig@aqarcode.test / RigPass1234   (the email form, not the Google button)
database   postgres://postgres@127.0.0.1:55432/aqar_dev?sslmode=disable
workspace  <the emulator uid>
```

## What it starts, and why each piece is needed

| Piece | Where | Why |
| --- | --- | --- |
| Postgres | `127.0.0.1:55432`, data in `/tmp/rig/pgdata` | most boxes have only the `psql` client, so the script takes a server from the `embedded-postgres` npm package |
| Schema + migrations | `scripts/apply-schema.mjs`, `scripts/apply-migrations.mjs` | the seed needs the real schema, including `crm.channel_feeds` and `crm.channel_feed_nights` from `0020_channel_feeds` |
| Auth emulator | `127.0.0.1:9099`, project `demo-aqarcode` | sign-in without a Google account; the `emulators` block lives in `firebase/firebase.json`, so no extra config file is needed |
| One verified user | emulator | the app refuses unverified identities, so the user is created and marked verified |
| Seeded workspace | `scripts/seed-dev-workspace.mjs` | a dozen prospects, contacts, opportunities, activities and channel feeds, all scoped to one workspace |
| The API | `127.0.0.1:3000` | `pnpm run dev`, with the emulator host and the local database exported from `/tmp/rig.env` |

## Signing in and shooting

Use the email form: fill `input[type=email]` and `input[type=password]`, then click `تسجيل الدخول`. The
Google button is for real accounts and will not work here.

To shoot a screen, start the application that owns it, for example `NEXT_E2E_API_ORIGIN=http://127.0.0.1:3000 pnpm --filter @aqar/crm-sales dev --port 3105` with the public Firebase values from `/tmp/rig.env`. Open it in a browser, sign in as above, navigate to
the route, and take the screenshot. For a proposal as a client would receive it, click `طباعة / PDF` on the
quote screen, or call `Page.printToPDF` over CDP.

## Notes

- Everything is local and disposable. `--reset` deletes the database directory; the seed refuses a hosted
  connection string unless it is forced.
- The emulator must run in its own session (`setsid`), otherwise it dies with the shell that started it. The
  script already does this.
- `/tmp/rig.env` holds the environment for any other process that has to talk to the same database, for
  example `source /tmp/rig.env && pnpm run db:migrate`.
