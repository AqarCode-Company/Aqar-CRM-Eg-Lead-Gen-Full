---
name: background-jobs-and-queues
description: Run work outside a request in Aqar CRM - the cron and schedule entries, the claim that stops two runs double-processing, the idempotency key, the retry numbers, and the dead-letter row and query - against the two crons and the three queue tables this tree already has.
---
# Background jobs and queues

## Purpose and scope

Owns work that leaves the request: what schedules it, what claims it, what makes a second run harmless, how many times it is retried and with what delay, where a permanent failure sits, and who reads it. It owns the two entries in `vercel.json` and the four claim patterns under `api/_lib`. It does not own the handler's identity and authorization (`backend-api`), the metric or alert itself (`observability`), the pipeline that deploys it (`devops-vercel`), or the table's shape (`database-schema-design`).

## When to activate

- Adding, moving or deleting anything in `vercel.json` `crons` or `schedules`.
- Writing a claim, a retry, a lease, a requeue or a job step.
- A job ran twice, did not run, ran for the wrong workspace, or left a row stuck in `claimed` or `running`.
- A scheduled post, a channel feed or a queued message did not go out and somebody asks why.
- Any question about at-least-once versus at-most-once for a specific effect in this repository.

Not for: a webhook the provider calls (`payments-and-billing` for money, `backend-api` for the rest), or a one-off script a human runs.

## Required investigation

1. Read `vercel.json`. It declares **two different mechanisms**: `crons` (legacy Vercel Cron Jobs) and `schedules` (Vercel Schedules). They have different limits and different jitter, so read both before saying "the cron".
2. Read the handler the entry points at: `api/cron/social.ts` → `handleSocialCron` → `publishDueAcrossWorkspaces` in `api/_lib/socialCron.ts` and `api/_lib/socialPublish.ts`; `api/channels/feed.ts` → `runScheduledSync` → `syncStaleFeeds` in `api/_lib/channelFeeds.ts`, then `rereadDuePages` in `api/_lib/pageRereads.ts`.
3. Read the claim the effect uses. There are four, and they are not interchangeable: `claimPostForPublishing` (`crm.social_posts`, status plus `xmin::text` version), `pullCommsQueue` (`crm.comms_outbox`, `for update skip locked`), `syncStaleFeeds` (`crm.channel_feeds.next_attempt_at`), and `runJobStep` (`crm.jobs` row lock plus `crm.job_items.position`).
4. Read how the run reports: the JSON body it returns, the `console.error` lines it writes, and whether any rule in `ops/alerts.json` reads a signal it produces.
5. Read `CRON_SECRET` handling in the handler you are touching. Both refuse with 503 when the secret is unset, and compare with `safeEqual` from `api/_lib/secretBox.ts`.

## Engineering principles

- **A cron is a clock, not a queue.** It says when to look; the table says what is due. Work that exists only in the schedule is work that is lost when the invocation is skipped.
- **Every run must be safe twice and able to catch up.** Vercel states cron delivery is best effort, can invoke the same run more than once, and does not retry a failure; the run must therefore be idempotent and reconciliation-based.
- **A claim is what buys at-most-once.** One `update ... where <expected state> and <version> returning id` decides which caller acts. A read followed by a write does not.
- **Name the guarantee per effect.** At-most-once for anything a client sees twice as a duplicate post or a duplicate email; at-least-once only where the effect is naturally idempotent.
- **Retry has a number.** A delay schedule and a cap, or no retry at all. A blind retry of an ambiguous provider outcome is worse than a recorded failure.
- **A failed row is not a dead letter until someone can find it.** Terminal state, a reason, an owner and a query that surfaces it.

## Current state, dated 2026-12-22

| Mechanism | Where | How it fires today | Limit that shapes the design |
| --- | --- | --- | --- |
| Vercel Cron Jobs | `vercel.json` `crons`: `/api/cron/social` at `0 16 * * *`, `/api/channels/feed` at `15 3 * * *` | HTTP `GET` at a UTC time, `Authorization: Bearer $CRON_SECRET` | Legacy feature; Vercel does not retry a failed invocation; on Hobby a job runs once per day and may fire at any point inside the hour |
| Vercel Schedules | `vercel.json` `schedules.channel-sync-retry`: `/api/channels/feed` every `*/15`, method `GET` | Same path, own name and history | On Hobby the most frequent schedule is every 15 minutes with a 15-minute jitter window, and scheduled runs count against the plan's run limit |
| Table queue | `crm.comms_outbox` (`status` queued, claimed, sent, failed, skipped; `claimed_at`, `attempts`, `last_error`) | Drained by `pullCommsQueue` when the mail agent asks | No lease and no reclaim today: a claimed row whose caller died stays claimed |
| Table job runner | `crm.jobs` + `crm.job_items` (`status` pending, running, done, failed, skipped; `stop_requested`) | `runJobStep`, called repeatedly by the screen, batch 2 by default, 5 maximum | No cron drives it; the work advances only while a caller steps it |

## Which guarantee each job needs

| Effect | What a second run would do | Guarantee | Where the code enforces it |
| --- | --- | --- | --- |
| Publish a scheduled social post | Post twice to a client's page | **At-most-once** | `claimPostForPublishing`: `status = 'publishing'` under the expected status and `xmin` version, before the Meta call. A failure is `status = 'failed'` with the provider's message; there is no automatic retry, and the code says so: "Reconcile before retrying" |
| Pull a channel calendar | Replace the same nights with the same nights | **At-least-once, idempotent** | `channelFeedSync` deletes and re-inserts the feed's nights in one transaction, and `syncStaleFeeds` re-reads only feeds whose `next_attempt_at` has passed |
| Send a queued email | Send the same message twice | **At-most-once, with a lease** | `pullCommsQueue` claims with `for update skip locked` and increments `attempts`; the lease is the missing half (see below) |
| Enrich one company from its website | Re-write the same proposal | **At-least-once, idempotent per company** | `runJobStep` marks each `job_items` row running then done or failed; #269 in flight adds the atomic batch claim |
| Take money | Charge twice | **At-least-once plus a dedupe key** | Not built. The rule and the table are in `payments-and-billing` |

## Implementation guidelines

### When a cron is the right tool, and when it is not

| Need | Use | Why |
| --- | --- | --- |
| Something must happen at a clock time whether or not anyone is logged in | A `crons` entry for daily, a `schedules` entry for anything more frequent | The platform owns the clock; the handler owns the work |
| A backlog that must drain, with retries and a cap | A table queue plus a sweep (`next_attempt_at <= now()`), triggered by a schedule | The queue survives a skipped run; the schedule only says when to look |
| Long work over hundreds of rows | `crm.jobs` stepped in batches, as `runJobStep` does | A function has a duration limit; the owner needs a stop button between batches |
| "Do this in 20 minutes for one user" | A row with a `due_at`, drained by the existing sweep | A new cron per feature multiplies the surface and the plan cost |
| Sub-second or ordered delivery | Neither. Not this platform | Jitter, best effort and duplicate invocation are documented behaviour |

### The claim, written out

The pattern that is correct here, from `claimPostForPublishing`:

```sql
update crm.social_posts
   set status = 'publishing', updated_at = now()
 where id = $1 and workspace_id = $2 and status = $3 and xmin::text = $4
   and ($5::boolean = false or (status = 'scheduled' and scheduled_at <= now()))
returning id;
```

Three rules make it a claim rather than a hope: the workspace predicate, the expected previous state, and a version (`xmin`) that changes under any other writer. `rowCount = 0` means somebody else owns it, and the caller must treat that as a refusal, not a retry. For a queue table, `for update skip locked` inside the `update` is the equivalent, as `pullCommsQueue` does.

**The missing half in `crm.comms_outbox`.** `claimed_at` is written and never read. If the caller dies between the claim and `recordCommsResults`, the row stays `claimed` forever and the message is silently lost. Until a reclaim exists, run it by hand, and treat this query as the fix to schedule:

```sql
update crm.comms_outbox
   set status = 'queued', claimed_at = null, last_error = 'lease expired'
 where workspace_id = $1 and status = 'claimed'
   and claimed_at < now() - interval '15 minutes'
returning id;
```

15 minutes is longer than any provider call in this repository and short enough that a stuck message is noticed the same hour. The same shape is already proven in `api/_lib/socialInbox.ts`, whose claim carries a 10-minute lease and a reclaim path (D-005 in `docs/decisions/decision-log.md`).

### Where the idempotency key lives

| Effect | Key | Storage |
| --- | --- | --- |
| Social post publish | The post row itself (`id` + `workspace_id`) plus its status transition | `crm.social_posts`; the external id is recorded on success, so a replay can be recognised |
| Channel feed pull | The feed (`feed_id`) plus the night (`night`) | `crm.channel_feed_nights` primary key `(feed_id, night)`, replaced wholesale per sync |
| Queued email | The outbox row id, and the provider's message id once known | `crm.comms_outbox.external_id` |
| Job item | The item id, one company per item | `crm.job_items` |
| Payment webhook | The provider's event or transaction id | `payments-and-billing` owns the table |

A key that is not stored is not an idempotency key. "We only call it once" is a statement about today's code, not about the next duplicate invocation.

### Retry policy, with numbers

| Job | Delays | Cap | Source |
| --- | --- | --- | --- |
| Channel feed pull | 5, 15, 60, 180 minutes after consecutive failures | Settles at the 180-minute staleness window and keeps trying on that cadence | `retryDelayMinutes` in `api/_lib/channelFeeds.ts`, `STALE_AFTER_MINUTES = 180` |
| Social post publish | None | None. One attempt, then `failed` | `publishAndRecord`; a duplicate post to a client page is worse than a late one |
| Queued email | Not implemented | `attempts` exists and is incremented on each claim; the rule to adopt is 3 attempts, then terminal `failed` | `pullCommsQueue` |
| Job item | None per item | One attempt per item; a failed item stays `failed` and the job's counter records it | `runJobStep` |

- A permanent failure is not retried on the fast path: `fetchOnce` returns `HTTP_404` and `HTTP_4XX` without a second attempt, because a wrong address does not become right.
- A failure does not stamp success. `channelFeedSync` writes `last_attempt_at` and `next_attempt_at` on failure and leaves `last_synced_at` alone, so staleness stays honest.
- An ambiguous provider outcome is never retried blind. It is recorded, and a human reconciles, which is exactly what `publishAndRecord` returns when the local claim was lost after the provider accepted the post.

### The dead-letter row in this schema

There is no dead-letter table, and none is needed yet: the terminal state is the dead letter, provided the row carries the reason.

| Job | Terminal row | Reason column | Visible today |
| --- | --- | --- | --- |
| Social post | `crm.social_posts.status = 'failed'` | `error` (first 500 characters) | Yes: the post row the screen reads |
| Channel feed | `crm.channel_feeds.last_status = 'failed'` | `last_error` (a code such as `HTTP_404`, not a sentence) | Yes: `channelFeedsOverview` returns `lastError` and `nextRetryAt` |
| Job item | `crm.job_items.status = 'failed'` | `error` | Yes: the jobs screen |
| Queued email | `crm.comms_outbox.status = 'failed'` | `last_error` | **No.** No screen and no alert reads it |

The query that drains the queue's failures, and the one to run before claiming there are none:

```sql
select id, channel, attempts, last_error, created_at
  from crm.comms_outbox
 where workspace_id = $1 and status = 'failed'
 order by created_at desc
 limit 50;
```

Requeue is an explicit act with a cap, not a bulk update:

```sql
update crm.comms_outbox
   set status = 'queued', claimed_at = null, last_error = null
 where id = $1 and workspace_id = $2 and status = 'failed' and attempts < 3
returning id;
```

Who looks at it: the workspace owner for anything workspace-scoped (a failed post, a failed feed), and the repository owner for a run that spans workspaces, which today means the cron's response body and the log line. A failure that only exists in a response body nobody stored is a failure nobody owns.

### Chunking, limits and overlap

- Keep each invocation small: `publishDueAcrossWorkspaces` takes 5 posts by default and 25 at most; `syncStaleFeeds` takes 50 feeds; `runJobStep` takes 2 items by default and 5 at most. The next run picks up the rest, which is why the sweep must be a query and not a loop over everything.
- Assume overlap. Two invocations can run at once, so every write in the loop must be conditional, and a failure in one item must not abort the batch: `syncStaleFeeds` wraps each feed in its own `try`.
- Time is read from the database, not the process. Due work is `next_attempt_at <= $1` or `scheduled_at <= now()`, and the tests pass `now` in so the behaviour is provable without waiting.
- A schedule that moves needs the handler's own rules re-read: `requestMethod` defaults to `POST` in `schedules` and `crons` sends `GET`; both handlers accept `GET` and `POST`, and a change to one must not leave the other refusing.

## Anti-patterns

- A cron that publishes, emails or charges without a claim, so an overlap sends twice.
- A retry loop with no cap, or a retry of an outcome the provider never confirmed.
- A `claimed` row with no lease, which turns a crash into a silent loss.
- A new cron entry per feature instead of a row the existing sweep drains.
- Reporting "the job ran" from the schedule entry rather than from the rows it changed.
- Treating a 200 response with an `error` in the body as success, or a 5xx as a retry signal for an effect that already happened.
- A failed row that no query, screen or alert surfaces.
- Writing `last_synced_at` on a failure, which hides staleness instead of showing it.

## Security considerations

- `CRON_SECRET` is the only credential on the cron path. Header bearer, never a query string, `safeEqual`, and 503 when unset: an open endpoint that publishes is worse than a late post.
- A cron run has no user in the request. Every statement it issues must carry the workspace from the row it read, never from a parameter it was handed.
- A job payload is not a place for customer data. `crm.comms_outbox` already holds the address and body it must send; do not copy them into a second table, a log line or a metric label.
- A schedule that targets a path is a public surface that authenticates by shared secret. Rotating the secret is a deploy; a leaked secret is an incident, not a config change.
- A dead-letter query returns customer addresses and message bodies. Run it read-only, do not paste its rows into a PR, an issue or a chat.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| A duplicate run is harmless | Run the handler twice over the same due row and assert one effect: `api/_lib/socialCron.test.ts`, `api/_lib/socialPublish.test.ts`, `api/_lib/channels.test.ts` |
| A missed run catches up | Move `next_attempt_at` into the past, run `syncStaleFeeds` once with a fixed `now`, assert the feed was read |
| A failure is terminal and readable | Force the provider to fail, assert `status = 'failed'` and the stored reason, then assert a second run does not retry it |
| The claim refuses a second owner | Call the claim twice with the same version and assert the second returns `rowCount = 0` |
| The secret is required | Call the handler with no header and with a wrong header, assert 401, and with `CRON_SECRET` unset, assert 503 |

Run `pnpm run test` and `pnpm run typecheck`. A local cron test is a `GET` to the handler; Vercel's own scheduler cannot be exercised from here, so a schedule change is verified by reading the entry and, after deploy, by the run history, and the report says which of the two happened.

## Definition of done

- [ ] The guarantee is named for the effect: at-most-once or at-least-once, and why.
- [ ] The claim is one conditional write with the workspace, the expected state and a version, and `rowCount = 0` is treated as a refusal.
- [ ] The idempotency key is stored, not assumed.
- [ ] Retries have delays and a cap, or are absent on purpose.
- [ ] A permanent failure is a terminal row with a reason, a named owner and a query or screen that surfaces it.
- [ ] The run is chunked, safe to overlap, and catches up from the table rather than from memory.
- [ ] `CRON_SECRET` is required, compared in constant time, and never in a query string.
- [ ] The test proves the second run, the missed run and the failed run, not only the happy path.

## External references

Opened 2026-12-22. Each states a platform behaviour this skill depends on.

- Vercel, [Cron Jobs](https://vercel.com/docs/cron-jobs): legacy in favour of Schedules, HTTP `GET` to the production deployment, `vercel-cron/1.0` user agent and `x-vercel-cron-schedule` header. Changed the rule that the two entries in `vercel.json` are different mechanisms.
- Vercel, [Managing cron jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs): "Vercel will not retry an invocation if a cron job fails"; delivery is best effort; the same run can be invoked more than once; Hobby jobs run once per day and may fire at any point inside the hour; `CRON_SECRET` is sent as a bearer token. This is the source for the idempotent-and-reconciliation-based rule.
- Vercel, [Schedules limits by plan](https://vercel.com/docs/schedules/limits): Hobby runs a schedule at most every 15 minutes with a 15-minute jitter window, 100 static schedules per deployment, 5,000 runs per billing period. This is why `channel-sync-retry` at `*/15` is the floor, not a preference.
- Vercel, [Schedules configuration](https://vercel.com/docs/schedules/configuration): the `schedules` property, one target per entry (`function`, `path`, `topic`, `entrypoint`), `requestMethod` defaulting to `POST`, and a Vercel Queues `topic` target. The `topic` target is noted here and not adopted: this repository's queue is a table.

## Related skills

`backend-api` for the handler and its authorization, `observability` for the metric and the alert that make a failure visible, `devops-vercel` for the deploy that carries the entry, `database-operations` for the claim's transaction and audit row, `payments-and-billing` for the webhook and reconciliation shape, `testing-quality` for what counts as proof.
