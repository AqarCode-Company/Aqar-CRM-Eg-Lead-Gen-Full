# Chatbot staging runbook

The module is merged (main `811e35c`) and green locally, but nothing is proven against Meta or
Telegram yet. This is the order to prove it in, and what "proven" means. Until section 5 passes, a
client's automation stays off and the site label stays **Coming soon**.

## 0. What must be true before staging starts

- `main` applies the full migration chain on an empty database and the suite is green. Verified when
  the module merged, on a fresh PostgreSQL 16 instance: `0000`–`0023` applied (the chain ended at
  `0023` then and runs to `0030` now), 79 tables, 701/701 tests, 15 integration suites, 48 of those
  tests against a real database.
- The Telegram dispatch fix is merged (branch `fix/telegram-webhook-dispatch`). Before it, every
  Telegram callback threw `ReferenceError: Cannot access 'method' before initialization` because
  `api/webhooks/meta.ts` read `method` above its declaration. `tsconfig.json` excludes `api`, so
  `pnpm run typecheck` never covered it; only a test that drives the real handler does.
- Staging has its own `ASSISTANT_ENCRYPTION_KEY`. Sealed channel credentials cannot be opened under
  another key, and copying production's key into staging would make production tokens readable there.
- There is a public HTTPS origin for the app. `APP_URL` must be that origin: the Telegram connector
  builds its callback from it and refuses a non-HTTPS, credentialed or missing value
  (`chatbot_tg_setup`).

## 1. Staging database

Use a Neon branch of the AqarCode project: copy-on-write, isolated, deleted with one call, and no
production row is touched. `POST /projects/{project_id}/branches` with no body branches from the
project's default branch and creates no compute until one is asked for
(https://neon.com/docs/guides/branching-neon-api).

1. Create branch `staging-chatbot`; take its connection string. It must **not** say `sslmode=disable`
   (that switch is for the local container; the pool otherwise requires TLS).
2. Confirm the target before writing anything:
   `select current_database(), inet_server_addr(), (select count(*) from crm.companies);`
   A number that looks like production means stop.
3. Dry run, then apply: `DATABASE_URL=<branch> pnpm run db:migrate:dry`, then `pnpm run db:migrate`.
4. Verify the two migrations landed and nothing later replaced them:

```sql
select version from crm.schema_migrations order by version;              -- head is 0030, with 0016 and 0018 in it
select table_name from information_schema.tables
 where table_schema = 'crm'
   and table_name in ('chatbots','chatbot_answers','chatbot_decisions','chatbot_staff_sends'); -- 4 rows
select column_name from information_schema.columns
 where table_schema = 'crm' and table_name = 'channel_accounts'
   and column_name = 'social_account_id';                                  -- 1 row
select column_name from information_schema.columns
 where table_schema = 'crm' and table_name = 'channel_conversations'
   and column_name = 'last_human_reply_at';                                -- 1 row
select provider_identity_missing from crm.inbox_items limit 1;            -- 0018's view, not 0014's
```

5. Rehearse the rollback on the branch (down then up for `0018`), so a bad staging test does not
   become a debate. Local rehearsal of that round trip already passed.

## 2. Staging deployment

Blocked today by the Vercel allotment on the Hobby plan (100 deployments per day, and a monthly
allotment per billable resource; https://vercel.com/docs/limits). Nothing about the code is waiting.

When it resets, pick one:

- **Preview deployment** of the fix branch with staging environment variables. Cheapest; the URL is
  per deployment, so `APP_URL` has to be set to that URL each time.
- **A separate `aqar-crm-staging` project** tracking `main`. Durable URL, one more set of env vars.

Either way: `DATABASE_URL` points at the Neon branch, `APP_URL` at the public origin, and the Meta
and Telegram secrets are staging values. Do not add a function: 11 exist and the cap is 12, so the
Telegram callback stays a branch inside `api/webhooks/meta.ts` (rewritten from
`/api/webhooks/telegram` in `vercel.json`).

## 3. Which accounts, and who owns the webhook

| Transport | What staging uses | Webhook ownership |
| --- | --- | --- |
| WhatsApp | The client's own WABA, `phone_number_id` and token, entered in **Connect client WhatsApp** | Per app: callback URL and verify token. A WABA's `subscribed_apps` edge returns a list of apps, so a staging app can be subscribed beside the production app |
| Messenger | An existing connected Facebook page with `pages_messaging` | Per app, per object: one callback URL. Repointing it to staging diverts production's page traffic for as long as the test runs |
| Instagram DM | An existing connected professional account with `instagram_manage_messages` | Same as Messenger |
| Telegram | A separate test bot from BotFather | One webhook URL per bot; the connector refuses to replace a webhook pointing elsewhere (`chatbot_tg_webhook_conflict`) |

Rules: no production credential, sealed token or client account in staging. For Messenger and
Instagram, a second Meta app used only for staging keeps production's callback intact; the
alternative is a maintenance window in which the production callback points at staging, and that
window must be announced, not assumed.

## 4. Per-transport end-to-end

Each row is a real message through the real provider. Record the message id, the timestamp, and the
screenshot of the thread.

**WhatsApp**
1. Connect with the client's test WABA → status `pending`, onboarding state `awaiting_webhook`.
2. Send a text from the designated test phone → status `connected`, one inbound row.
3. Add one approved answer, enable the bot, ask that exact question → the reply arrives in WhatsApp.
4. Ask a price question → handoff row with `price_or_discount`, `needs_human`, `bot_paused`, no reply.
5. Reply as staff from the thread → arrives. Resume → the bot answers the next message again.
6. Negative: replay the same webhook body (Meta retries) → no second reply.
7. Negative: move `window_expires_at` into the past on staging, send again → no free-form send, a
   `window_closed` handoff instead.

**Messenger / Instagram DM** — link, then DM the page or the professional account, confirm
`pending → connected`, enable, one answered question, one price handoff. On Instagram, confirm the
inbox shows exactly one row for the provider message id, and that a message already present in the
legacy store does not appear twice.

**Telegram** — connect the test bot (`pending`, webhook registered), send a private message
(`connected`), enable, ask, then confirm a group message is ignored and a replayed update produces
one reply.

**Cross-tenant** — a second workspace gets 404 for the first workspace's bot, answers, conversation
and staff send.

## 5. Exit criteria and the gate

All four transports: a real inbound reached `connected`, one question answered, one handoff, one
staff reply, one resume, one replay with no double send. `crm.inbox_items` returns one row per
provider message id. No decision left in `uncertain`.

Only then: enable automation for a client, and only then change the site label. Both are the user's
call, not a consequence of the tests passing.

## 6. Rollback

- A misbehaving bot: disable it in the UI. No schema change, no deploy.
- Schema: `0018` down restores `0014`'s inbox view and drops the transport links; `0016` down removes
  bots, answers, decisions and staff-send claims while leaving existing channel messages and handoffs.
  Apply the downs in that order, `0018` before `0016`.
- Staging database: delete the Neon branch.

## 7. Decisions needed before section 1 can run

1. Neon branch or a second Neon project for staging (cost and lifetime).
2. A second Meta app for staging, or a stated maintenance window on the production callback.
3. The designated test accounts: his own WhatsApp number for the demo, which page and which
   professional account, and a test Telegram bot.
4. Preview deployment or a dedicated staging project.
