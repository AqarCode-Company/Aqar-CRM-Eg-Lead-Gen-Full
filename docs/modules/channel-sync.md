# Channel sync

Booking.com, Airbnb and Expedia each publish an iCalendar URL per listing. The CRM reads those
calendars so a property can see which nights are already sold elsewhere, and publishes one calendar
of its own for the channels to read. The screen is `/channels`; the code is `api/_lib/channelFeeds.ts`
(database and network), `api/_lib/channelSync.ts` (parsing and night arithmetic) and
`api/channels/feed.ts` (the route that serves our own feed and runs the scheduled pull).

## Fetch safety

The calendar address is entered by a workspace user, so it is untrusted. `fetchCalendar` refuses
anything that is not `http(s)` or that embeds credentials, and every hop - including each redirect,
up to four - must pass `publicHostCheck` (no IP literals, no `localhost`/`.local`/`.internal`, and no
hostname resolving to a private, loopback or link-local address). Redirects are followed manually
so a public address cannot bounce the server into an internal one. A refused address is recorded
as an ordinary failed attempt (`UNREACHABLE`), not as a successful read. The same guard is used by
skill import; there is one implementation in `api/_lib/skills.ts`.

## What a pull writes

| Column | Meaning | Written on |
| --- | --- | --- |
| `last_synced_at` | when the calendar was last read successfully | success only |
| `last_attempt_at` | when we last tried, whatever the outcome | every attempt |
| `failure_count` | consecutive failures; back to zero on a success | every attempt |
| `next_attempt_at` | when the next automatic attempt is allowed | every attempt |

`next_attempt_at` is the one question the scheduled pull asks. It is null on a feed that has never
been tried, which is what makes a new feed due.

## Retry schedule

A successful pull schedules the next one at `STALE_AFTER_MINUTES` (180). A failed pull schedules it
sooner, and the delay grows with `failure_count`:

| Consecutive failures | Next attempt |
| --- | --- |
| 1 | 5 minutes |
| 2 | 15 minutes |
| 3 | 60 minutes |
| 4 and beyond | 180 minutes, the same window a healthy feed has |

The escalation lives in `retryDelayMinutes` in `api/_lib/channelFeeds.ts`, so the screen, the pull and
the tests read one definition. A feed that keeps failing is therefore retried a few times with a
growing delay and then settles at the ordinary cadence instead of being asked on every run.

A failure is never written to `last_synced_at`. That was the defect this schedule replaced: a failed
pull used to look freshly read, so the staleness check skipped the feed for three hours, and with a
daily cron for a day, unless someone pressed «زامن الآن».

## How the pull is scheduled

Two entries in `vercel.json`, on purpose:

- `schedules.channel-sync-retry` calls `GET /api/channels/feed` every fifteen minutes. Vercel
  Schedules run at most every fifteen minutes on Hobby; Cron Jobs run at most once a day there. This
  is the loop that turns the retry delays above into real attempts.
- `crons` still holds `/api/channels/feed` at `15 3 * * *`. It is the floor: if the schedule stops
  firing, the feed is still pulled once a day.

The same clock then opens the cited pages that are due again (`rereadDuePages` in
`api/_lib/pageRereads.ts`, BR-56), after the calendars and in at most a minute. If that part fails, the
answer carries `"pages": null` and the calendars are not affected.

Both halves of the route are guarded by `CRON_SECRET`: Vercel sends it as
`Authorization: Bearer $CRON_SECRET` on a cron or a schedule invocation, and a request with no token
and no matching header is a 401.

One failing feed does not stop the others: each feed is attempted inside its own `try`, a failure is
recorded against that feed, and the run carries on. The route answers with a summary
(`checked`, `ok`, `failed`, `failures`), and each failure carries the time of its next attempt.

## Reading it on the screen

A failed feed shows its error and, under it, when the next automatic attempt is due
(`channels.nextRetry`), so the state is not mistaken for "nothing will happen until I press
something".

## Tests

- `api/_lib/channelFeeds.test.ts` - the retry delay by failure count, the cap, and the existing
  parsing and validation.
- `api/_lib/channelFeedRetry.integration.test.ts` - the real pull against a real database and a real
  HTTP server that answers one calendar and fails the other. It needs `TEST_DATABASE_URL`, like the
  other integration suites.
