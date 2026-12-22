---
name: payments-and-billing
description: Take money in Aqar CRM through Paymob, Kashier or Fawry - verify the callback before parsing it, make a replay harmless with a stored event key, prove the ledger against the provider, refund without rewriting history, and keep card data out of this codebase - written as the handler, the table and the query this repository would run.
---
# Payments and billing

## Purpose and scope

Owns money: the checkout hand-off, the provider callback, the ledger that records what was charged and refunded, the job that proves the ledger against the provider, the separation of test and live credentials, and the card-data boundary. It does not own the order's product rules (`domain-modeling`), the workspace isolation of the order tables (`tenant-boundaries`), the schema mechanics (`database-migrations`), or the secret storage policy (`security-review`).

## When to activate

- Any work that adds a payment provider, a checkout, a callback, a refund, a receipt or a price that is charged.
- Any change to `api/webhooks/*`, to a provider SDK, or to an environment variable whose name contains a provider.
- A payment that is recorded but not paid, paid but not recorded, paid twice, or refunded twice.
- A question about what the customer sees while a payment is unconfirmed.

Not for: the price list itself (`docs/domain/website-pricing.md`), or invoicing a client by bank transfer, which has no callback.

## Current state, dated 2026-12-22

| Thing | State |
| --- | --- |
| A payment gateway integration | **Does not exist.** No provider SDK, no `api/webhooks/paymob.ts` or `kashier.ts`, no key in `.env.example`, no payment table in `db/migrations` |
| What the product promises | One Egyptian gateway per store project, "wired with a verified webhook" (`0017_website_pricing.sql`); product copy names Paymob, Kashier or Fawry depending on the surface (`api/_lib/socialMarket.ts`) |
| Providers this skill covers | **Paymob, Kashier and Fawry**, the set the owner settled on 2026-12-22 (D-011). Paymob and Kashier carry rules below because their documentation was opened; **Fawry is a supported gateway with no integration and no documentation opened**, so it carries six questions to answer before code, not a rule |
| The copy that promises a gateway | The catalogue seed (`0017_website_pricing.sql`) says "Paymob or Fawry" and one sales answer said "Paymob or Kashier"; the set is now all three. The code copy is corrected in this commit, and the live catalogue row is a data edit through the pricing editor at `/websites/pricing`, not a rewrite of an applied migration |
| What exists that this skill reuses | `safeEqual` (`api/_lib/secretBox.ts`), the raw-body pattern in `api/webhooks/resend.ts`, the conditional-claim pattern in `api/_lib/socialPublish.ts`, the transactional audit row rule (`database-operations`) |

Everything below marked **proposed** is not in the tree. It is the shape to build, and it needs the new-table gate in `database-schema-design` plus `tenant-boundaries` review before it is a migration.

## Engineering principles

- **The provider is the source of truth for money, and the ledger is the source of truth for what we did about it.** The two are reconciled by a job, never by hand-editing a row.
- **Verify before parse.** A signature check reads the exact bytes received, before any JSON is parsed, because parsing first means an attacker's payload has already been interpreted.
- **A duplicate delivery is normal traffic.** Every callback is keyed by the provider's own identifier and inserted under a unique constraint, so the second one is a no-op with a 200.
- **A redirect is not a payment.** The page the customer returns to is a display; only the server-to-server callback or a reconciliation match changes state.
- **Money is an integer in minor units.** No float, no rounding in the ledger, no arithmetic that mixes currencies.
- **Card data never reaches this codebase.** This is a boundary, not a preference, and it decides which flows are refused.

## The PCI boundary, as a rule with a consequence

> Card data never touches this codebase.

Card data means the primary account number, the security code, the full expiry, track data, or anything that can reconstruct them. The consequence, stated so it decides a design instead of being admired:

| If a flow would need... | Then |
| --- | --- |
| A card number typed into a form we render | **Refused.** Use the provider's hosted page, its embedded checkout, or a payment session it owns, so the number goes from the customer's browser to the provider and never through our origin, our function, our logs or our database |
| The security code | **Refused**, for the same reason, even in a "tokenise this" step |
| Storage of a card for later charges | **Refused.** If a repeat charge is needed, the provider stores the token and we store only its reference |
| A card number in a test fixture | **Refused.** Test numbers belong to the provider's sandbox documentation, and no real number belongs in a fixture, a screenshot, a log or a ticket |
| Displaying the card the customer used | Allowed from the provider's masked value only. Kashier's payload sends `card.cardInfo.maskedCard`; that is the value to store, and it is the only one |

What the ledger may store about a payment: the provider name, the provider's transaction and order identifiers, the amount in minor units, the currency, the status, the kind (charge, refund, void), the timestamps, and the masked card brand at most. Never the full body the provider sent: it carries the customer's name, email and phone, and those belong in the CRM's own tables with their own retention (`data-lifecycle-and-privacy`).

If a future requirement genuinely needs card data in our systems, that is a different business with its own compliance scope. It is not a feature to add here; it is a decision for the owner, and the answer today is no.

**This holds for all three gateways.** Paymob, Kashier and Fawry are held to the same boundary: a flow that would need a card number in a form we render is refused, and the refusal is the answer, whatever that gateway's documentation offers. Nothing about a new provider reopens this.

## Implementation guidelines

### Step 1: the checkout hand-off

1. Create the order row first, in the workspace, with an amount computed on the server from the catalogue. A client-supplied amount is a defect: the customer's browser can send anything.
2. Create the provider session from the server with that amount, the currency, and our order reference as the provider's merchant order reference (Paymob calls it `special_reference` in the intention; Kashier calls it `merchantOrderId`). That reference is what makes reconciliation possible later.
3. Redirect the browser to the provider's hosted page. Nothing about the card is ours to see.
4. The order stays `pending` until a verified callback or a reconciliation match says otherwise.

### Step 2: the callback handler

Files: `api/webhooks/paymob.ts` and `api/webhooks/kashier.ts`, thin adapters over `api/_lib/payments/*`, following the raw-body pattern of `api/webhooks/resend.ts`. The handler does these things in this order and nothing else.

| # | Step | Failure answer |
| --- | --- | --- |
| 1 | Read the raw body (bounded, as `readRawBody` in `api/social/data-deletion.ts` and `api/webhooks/resend.ts` do) | 400, nothing stored |
| 2 | Verify the signature over those exact bytes | 401, nothing stored, log the provider and the reason only |
| 3 | Parse and validate the shape | 400 |
| 4 | Insert the event key; if it already exists, stop | 200, duplicate |
| 5 | In one transaction: insert the ledger row, apply the order transition conditionally, write the audit row | 500, so the provider retries |
| 6 | Answer 200 only after the commit | - |

### Step 3: signature verification, with the field each provider actually sends

**Paymob** sends the signature as a **query parameter named `hmac`**, not a header. It is HMAC-SHA512 over twenty fields, concatenated in a fixed documented order with no separators, keyed with the HMAC secret from the dashboard. The order differs between the two callback types: the processed callback uses `obj.id` and `order.id`, the response callback uses `id` and `order_id`. Read `https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback` before writing the string builder, and write it as an explicit ordered array so a refactor cannot reorder it silently:

```ts
// The order is the documentation's, not ours. Do not sort, do not join with a separator.
const FIELDS = ['amount_cents','created_at','currency','error_occured','has_parent_transaction',
  'obj.id','integration_id','is_3d_secure','is_auth','is_capture','is_refunded',
  'is_standalone_payment','is_voided','order.id','owner','pending','source_data.pan',
  'source_data.sub_type','source_data.type','success'] as const;
const payload = FIELDS.map((f) => readPath(body, f) ?? '').join('');
const expected = createHmac('sha512', hmacSecret).update(payload).digest('hex');
if (!safeEqual(expected, String(query.hmac ?? ''))) return unauthorized();
```

**Kashier** sends the signature in the **`x-kashier-signature` header**. It is HMAC-SHA256 over the `data.signatureKeys` array sorted alphabetically, each pair written `key=urlEncoded(value)` and joined with `&`, keyed with the **Payment API Key for that mode**. Compare the hex digest case-insensitively with `safeEqual`.

```ts
const keys = [...body.data.signatureKeys].sort();
const payload = keys.map((k) => `${k}=${encodeURIComponent(String(body.data[k] ?? ''))}`).join('&');
const expected = createHmac('sha256', paymentApiKeyForMode).update(payload).digest('hex');
if (!safeEqual(expected, String(headers['x-kashier-signature'] ?? '').toLowerCase())) return unauthorized();
```

Both secrets come from the environment and neither has a default: a missing secret answers 503 and accepts nothing, the way `handleSocialCron` refuses when `CRON_SECRET` is unset.

### Step 4: the idempotency table and the insert that makes a replay harmless

```sql
-- proposed: needs the new-table gate, tenant review, and a migration number from the ledger
create table crm.payment_events (
  id                      text primary key,
  workspace_id            text not null references crm.workspaces(id) on delete cascade,
  provider                text not null check (provider in ('paymob','kashier')),
  provider_transaction_id text not null,
  kind                    text not null check (kind in ('pay','authorize','capture','refund','void','reversal','reject')),
  amount_minor            bigint not null check (amount_minor >= 0),
  currency                char(3) not null,
  order_id                text not null,
  received_at             timestamptz not null default now(),
  unique (provider, provider_transaction_id, kind)
);
```

The insert is the whole idempotency mechanism, and the `rowCount` decides the outcome:

```sql
insert into crm.payment_events
  (id, workspace_id, provider, provider_transaction_id, kind, amount_minor, currency, order_id)
values ($1,$2,$3,$4,$5,$6,$7,$8)
on conflict (provider, provider_transaction_id, kind) do nothing
returning id;
```

Zero rows returned means this event was already handled: commit, answer 200, and return. The key is the provider's transaction id plus the kind, because a refund arrives as its own transaction (Paymob sends a child transaction and a callback on the parent; Kashier sends `refund` or `partial_refund` as its own event). Never key on a timestamp: Stripe's own guidance is that distinct events can share a `created` value, so a timestamp cannot decide whether an event was already processed.

### Step 5: the ledger

```sql
-- proposed, same gate as above
create table crm.payments (
  id                      text primary key,
  workspace_id            text not null references crm.workspaces(id) on delete cascade,
  order_id                text not null,
  provider                text not null check (provider in ('paymob','kashier')),
  provider_transaction_id text not null,
  parent_transaction_id   text,
  kind                    text not null check (kind in ('charge','refund')),
  amount_minor            bigint not null check (amount_minor > 0),
  currency                char(3) not null,
  status                  text not null check (status in ('pending','paid','failed','refunded','partially_refunded','voided')),
  occurred_at             timestamptz not null,
  unique (provider, provider_transaction_id, kind)
);
```

- Append only. A refund is a new row, never an edit of the charge. The order's `refunded_minor` is a derived sum, recomputed in the same transaction, and it may never exceed the charge.
- Conditional transitions, the same shape as the publishing claim: `update ... where id = $1 and workspace_id = $2 and status = $3 returning id`, so a late `pay` cannot overwrite a `refund`.
- Compare the amount and the currency against the order before writing. A mismatch is a rejection and an alert, never an adjustment: `amount_cents` for Paymob is documented in minor units, while Kashier's payload field is `amount` and its unit must be confirmed from Kashier's own documentation before the comparison is written. Until it is confirmed, store what the provider sent and compare it in a test against a known charge, rather than assuming.
- Order states this repository would use: `pending` → `paid` on a verified charge; `paid` → `partially_refunded` or `refunded` from the summed refunds; `pending` → `failed` on a definitive failure. A `PENDING` status from Kashier is not a failure and not a success: it leaves the order where it is and the reconciliation job resolves it.

### Step 6: the reconciliation job, and the query that proves the ledger

A daily `schedules` entry (see `background-jobs-and-queues`) over a window that starts at the last run's `covered_until`, so a missed run catches up. It is idempotent and it never writes money.

The ledger side, per workspace and window:

```sql
select p.order_id, p.provider, p.provider_transaction_id, p.kind,
       p.amount_minor, p.currency, p.status
  from crm.payments p
 where p.workspace_id = $1
   and p.occurred_at >= $2 and p.occurred_at < $3
 order by p.order_id, p.occurred_at;
```

The other direction, which is the one that finds a missed callback: an order that says it is paid with no charge behind it.

```sql
select o.id, o.status, o.total_minor, o.provider_order_reference
  from crm.website_orders o
 where o.workspace_id = $1
   and o.status in ('paid','partially_refunded','refunded')
   and not exists (
     select 1 from crm.payments p
      where p.workspace_id = o.workspace_id and p.order_id = o.id
        and p.kind = 'charge' and p.status in ('paid','partially_refunded','refunded'));
```

(`crm.website_orders` is proposed with the payments work; this repository has no order table today.)

The provider side, for each order id in that window:

| Provider | Call | What proves agreement |
| --- | --- | --- |
| Kashier | `GET https://api.kashier.io/v3/payment/orders?search=<merchantOrderId>&startDate=...&endDate=...` (live), `test-api.kashier.io` in test, `Authorization: <secret key>` | `transactions[].reconcilation` and `transactions[].merchantWebhookReconciliation`, each `OK`, `Failed`, `Not_Exists` or `NA`. `OK` means the two records agree, not that the money succeeded: read the transaction's own `status` for that |
| Paymob | Transaction inquiry by order id or merchant order id (`special_reference`), or by transaction id, with an `auth_token` from the Authentication Request | `amount_cents`, `success`, `is_refunded`, `refunded_amount_cents`, `is_voided` compared field by field with the ledger row |

The job's output is a report, and the report is stored so "we reconciled" is a query and not a claim:

```sql
-- proposed
insert into crm.reconciliation_runs
  (id, workspace_id, provider, covered_from, covered_until, checked, matched, mismatched, missing_locally, missing_at_provider, ran_at)
values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now());
```

Rules for the job: a mismatch is an incident with a named owner, not an automatic correction; the job's own failure is visible (a metric or an alert, `observability`); and it must never log an amount next to a customer name.

### Step 7: what happens when a webhook is missed

A callback that never arrives and one that arrives late must end in the same place: the order is resolved by reconciliation, not by hope.

| Provider | Retry the provider performs | Recovery we run | What the customer sees meanwhile |
| --- | --- | --- | --- |
| Kashier | Delivery records expose `pending`, `delivered`, `retrying`, `failed`, with `attempts` and per-attempt responses, and a resend endpoint per record (rate-limited, 429 on repeats) | Read the delivery record, resend it, or reconcile the order | "Awaiting confirmation", never "paid" |
| Paymob | The callback pages opened on 2026-12-22 document the callbacks and the HMAC and state no retry policy and no delivery-record API | Transaction inquiry by order id, which is why the reconciliation job is the only detector | "Awaiting confirmation" |
| Stripe (the reference for correct behaviour, not used here) | Retries undelivered events for up to three days; the List Events API with `delivery_success=false` replays a backlog inside a 30-day window | Replay from the event list, then reconcile | "Awaiting confirmation" |

Three rules follow. A missed callback is never resolved by trusting the browser. An order is never marked paid by a human editing a row; the correction is a reconciliation run that records why. And the pending state must be a real screen state, because it is the state a customer will be in when something is wrong.

### Step 8: refunds and partial refunds

- A refund is a ledger row of its own, with its own provider transaction id, and the charge row is never edited.
- Partial refunds are additive until the charge is exhausted: the sum of refund rows may equal but never exceed the charge amount. Paymob documents that a refund cannot exceed the original and that partial refunds can be issued until the full amount is refunded; its API takes `transaction_id` and `amount_cents`.
- Paymob sends callbacks for the parent transaction with `is_refunded: true` and the refund's own transaction carries `parent_transaction`, so the ledger's `parent_transaction_id` is what links them.
- Kashier emits `refund` and `partial_refund` as separate events, and its documentation warns that subscribing a webhook to `refund` does not deliver `partial_refund`. Subscribe to both, and never branch on the event name alone: read `data.status`.
- A refund is issued from the server with an idempotency key of our own (the refund's internal id), so a double click does not refund twice.
- Refunding in full does not delete the order. It moves it to `refunded`, and the history stays.

### Step 9: test versus live, as an environment rule

| Rule | Kashier | Paymob |
| --- | --- | --- |
| Keys are mode-scoped | Four keys: Payment API Key and Secret Key for test, the same pair for live; test keys are prefixed `ksk_test_`, live keys `ksk_live_` and are shown once | Secret Key and Public Key are mode-specific (a live/test toggle changes the value and the prefix); **the API Key is the same in both environments** |
| Hosts differ | `test-api.kashier.io` and `test-fep.kashier.io` versus `api.kashier.io` and `fep.kashier.io`; checkout is the same host with a `mode` parameter | Same base API for both modes; the mode comes from the key |
| The signature key follows the mode | The redirect and webhook signatures are computed with the Payment API Key for that mode | The HMAC secret is per integration and per mode |
| Consequence here | Because Paymob's API Key is shared, **the environment is pinned by an explicit configuration value plus the key set, never inferred from a key's shape** | Same |

- A live key exists only in the production environment. Preview deployments and local development get test keys or none (`security-review`: previews are not production).
- A test-mode charge in production is a bug; a live charge during a test is an incident that includes a refund and a report.
- Verify each payment method once, live, with the smallest amount the method accepts, then refund it immediately. Kashier's own go-live checklist recommends exactly this, because sandbox methods and live methods differ and some outcomes cannot be produced in test.
- The mode is recorded on every ledger row (`provider` plus a `mode` column, or a distinct provider value), so a report can never mix test and live money.

## Fawry: supported, not integrated

The owner settled the gateway set as Paymob, Kashier and Fawry on 2026-12-22. Fawry is therefore a
gateway this product sells and does not yet integrate, and the honest state of it is: **no code, no
documentation opened, no rule stated here.** What follows is what must be answered from Fawry's own
current documentation before a line of Fawry code is written, with the person who owns the payments
work as the owner of each answer.

| # | Question that must be answered first | Why it blocks the code |
| --- | --- | --- |
| 1 | What signs a callback, with which algorithm and secret, and does it arrive as a header or a query parameter? What is that secret called in their dashboard? | The handler's first step cannot be written without it. A guessed scheme either accepts forgeries or rejects real payments, and both are worse than not shipping |
| 2 | If the signature covers a concatenation, in what field order, with what separator, and how are missing values encoded? | Paymob's order is fixed and differs between its two callback types. A guessed order verifies nothing, and the failure looks like "every callback is forged" |
| 3 | Which exact status values mean paid, failed, pending, refunded, partially refunded and voided? | The ledger's conditional transitions and the order states need the literal values. A `PENDING` that is read as paid is money we did not take |
| 4 | Is a refund a separate transaction with its own identifier, or a field on the charge? Is a partial refund a distinct event? | Decides the idempotency key in `crm.payment_events` and whether a refund callback updates the parent row or inserts its own |
| 5 | What identifies a replayed callback: a transaction id, an event id, or a reference we supplied at checkout? | The unique key on `payment_events`. Without it, a replay is a second charge in the ledger |
| 6 | Which hosts and which keys separate test from live, and is the signature key mode-scoped? | The environment rule. Paymob's shared API Key is the proof that this cannot be assumed from a key's shape |

Until those six are answered and recorded here, the state is:

- Fawry appears in the provider table with no code path that selects it.
- A checkout that asks for Fawry is refused with a stable error code, not silently served by another
  gateway. Charging someone through a gateway they did not choose is worse than declining the order.
- No Fawry field, status or header name is written into the ledger, the event table or the handler
  "for later". A placeholder that looks like a decision is how a wrong scheme survives review.
- The six answers, once obtained, arrive with their documentation URL and the date it was opened, the
  way every other provider claim in this skill does.

## Anti-patterns

- Marking an order paid from the redirect the customer returns on.
- Verifying the signature after parsing the body, or verifying a re-serialised body instead of the bytes received.
- Trusting `event` or a "success" field instead of the documented status field.
- Keying idempotency on a timestamp, a customer email, or an amount.
- A refund that edits the charge row, or a "fix" that updates a ledger amount in place.
- Retrying a charge whose outcome was ambiguous, instead of reconciling it.
- Storing the provider's whole payload because it is convenient, and with it the customer's name, email and phone.
- Assuming Kashier's `amount` and Paymob's `amount_cents` share a unit.
- A test/live switch implemented as "remember to change the env var".
- A reconciliation job that corrects money automatically, or one whose failure nobody sees.
- A Fawry field, status or header name written into code, a table or a fixture before its documentation has been opened and the six questions answered.

## Security considerations

- The callback is an unauthenticated public endpoint that changes money. Signature first, workspace from the order reference, never from the payload's own workspace field.
- Both providers' secrets are server-only, in the platform's environment, never in a `VITE_` or `NEXT_PUBLIC_` variable, never in a client bundle, never in a log line or a ticket.
- The HMAC comparison is constant-time (`safeEqual`); a `===` on a secret is a finding.
- A callback payload is untrusted input even after the signature passes: validate the shape with the project's Zod conventions and reject unknown kinds.
- Amounts, card masks and customer names do not go into metric labels. `observability`'s rule about bounded labels applies with money on it.
- A refund is a money movement and needs the owner's authority like any other: the agent prepares it, the owner approves it, the ledger records who asked.
- Never run a live charge to "see if it works". The sandbox exists, and the smallest live amount is for method verification only.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| A replay is harmless | Post the same signed payload twice; assert one `payment_events` row, one ledger row, and 200 both times |
| A forged payload is refused | Post with a wrong HMAC or a wrong header; assert 401 and zero rows |
| A tampered body is refused | Change one field after signing; assert 401 |
| Out-of-order delivery cannot corrupt state | Send the refund callback before the charge callback; assert the conditional transition refuses and the ledger has both rows |
| An amount mismatch is rejected | Send a callback whose amount differs from the order; assert a rejection and an alert-worthy log, not an adjustment |
| A missed callback is found | Seed a paid order with no ledger row, run the reconciliation query, assert it appears in the mismatch report |
| Test and live cannot mix | Assert a live key is absent from the preview environment and that a test-mode row is marked as such |

Run `pnpm run test`, `pnpm run typecheck` and, for anything touching the schema, `pnpm run db:migrate:dry`. Provider sandbox calls are made against the providers' test hosts only; the report says which calls were made and which were not.

## Definition of done

- [ ] No card data can reach this codebase through the flow, and the flow is a hosted or provider-owned surface.
- [ ] The signature is verified over the raw bytes, before parsing, with the field or header the provider actually sends, compared in constant time.
- [ ] Every callback is inserted under a unique provider key, and a duplicate returns 200 without a second effect.
- [ ] The ledger is append-only, amounts are integers in minor units, and the currency is stored and compared.
- [ ] A refund is its own row, partial refunds sum to no more than the charge, and the charge is never edited.
- [ ] The reconciliation job exists, is idempotent, catches up from its last window, stores its report, and changes no money.
- [ ] A missed webhook has a stated recovery path for each provider, and the customer's screen says "awaiting confirmation" until it resolves.
- [ ] Test and live keys are separated by configuration, recorded on every row, and absent from preview.
- [ ] The order transition is conditional and tested against an out-of-order delivery.
- [ ] Fawry is either absent from the code, or its six questions are answered with a documentation URL and a date and recorded in this skill.

## External references

Opened 2026-12-22. The date in brackets is the page's own "Last Updated Date" where it states one.

- Paymob, [HMAC](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac) [2026-06-01]: the callback carries an HMAC query parameter; recreate it with the received data and the HMAC secret and compare. Source of the "query parameter, not header" rule.
- Paymob, [HMAC Transaction Callback](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback) [2026-06-01]: the twenty fields, their fixed order, the `obj.id`/`order.id` versus `id`/`order_id` difference, and SHA-512. Source of the field list above.
- Paymob, [Overview](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac) and [Transaction callbacks](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks) [2026-06-01]: processed versus response callback, the fields `id`, `success`, `order.id`, `is_refunded`, `refunded_amount_cents`, `is_voided`, `is_captured`, and the instruction not to update the order from the response callback because the customer may never complete the redirect. Source of the "a redirect is not a payment" rule.
- Paymob, [Refund](https://developers.paymob.com/paymob-docs/payments-and-features/managing-payments/refund) [2026-06-01] and [Refund API](https://developers.paymob.com/paymob-docs/developers/manage-payment-apis/refund) [2026-06-28]: full and partial refunds, the amount may not exceed the original, partial refunds until the full amount, `transaction_id` plus `amount_cents`, callbacks on the parent transaction with `is_refunded`, and `parent_transaction` on the refund. Source of the refund rules.
- Paymob, [Getting integration credentials](https://developers.paymob.com/paymob-docs/need-help/setup-guides/getting-integration-credentials): secret and public keys are mode-specific with live/test prefixes, and **the API Key is the same for both environments**. Source of the environment-pinning rule.
- Paymob, [Transaction inquiry by order id or reference](https://developers.paymob.com/paymob-docs/developers/transaction-inquiry-apis/transaction-inquiry/by-order-id-or-reference) [2026-06-28]: retrieve the last transaction by order id or merchant order id with an auth token, returning `amount_cents`, `success`, `is_refunded`, `is_voided`. Source of the Paymob side of reconciliation. **No retry policy or delivery-record API was found in the Paymob pages opened**, which is why the reconciliation job is stated as the only detector.
- Kashier, [Webhooks](https://developers.kashier.io/docs/webhooks): the event object, the instruction to branch on `data.status` and never on `event`, and the signature over `data.signatureKeys` with the Payment API Key compared to `x-kashier-signature`. Source of the header name and the status rule.
- Kashier, [Webhook payloads](https://developers.kashier.io/docs/webhooks/payloads): the eight event types including `refund` and `partial_refund`, the payload shape, `signatureKeys`, and `card.cardInfo.maskedCard`. Source of the masked-card-only rule.
- Kashier, [Webhook management](https://developers.kashier.io/docs/webhooks/manage): delivery records with `pending`, `delivered`, `retrying`, `failed`, `attempts` and per-attempt responses; a resend endpoint with a 429 rate limit; a `refund` subscription does not cover `partial_refund`. Source of the missed-webhook recovery path and the subscribe-to-both rule.
- Kashier, [Going live](https://developers.kashier.io/docs/get-started/going-live): four mode-scoped keys, `ksk_test_`/`ksk_live_`, the test and live hosts, live keys shown once with an IP allow-list, the signature key following the mode, and the advice to verify each method live with the smallest amount and refund it. Source of the test/live table.
- Kashier, [Order reconciliation](https://developers.kashier.io/docs/accept-payments/order-reconciliation): the orders endpoint for test and live, and the `reconcilation` and `merchantWebhookReconciliation` verdicts `OK`, `Failed`, `Not_Exists`, `NA`, with the warning that `OK` means agreement and not success. Source of the reconciliation comparison and the spelling to match.
- Stripe, [Idempotent requests](https://docs.stripe.com/api/idempotent_requests): a client-generated key of up to 255 characters, results kept for at least 24 hours on API v1, and a reused key treated as new after removal. Source of the rule that a key is stored with a retention window, not assumed.
- Stripe, [Webhook best practices](https://docs.stripe.com/webhooks/best-practices): no ordering guarantee, `created` in seconds cannot decide order or prior processing, and processed event ids are how duplicates are recognised. Source of the "never key on a timestamp" rule.
- Stripe, [Manage webhook endpoints](https://docs.stripe.com/webhooks/signature): retries for up to three days, and the List Events API with `delivery_success=false` to process a backlog, inside a 30-day window. Source of the reference behaviour in the missed-webhook table.

## Related skills

`background-jobs-and-queues` for the reconciliation schedule and the retry rules, `database-operations` for the transactional audit row and the restore path, `security-review` for the trust boundary and the secret handling, `tenant-boundaries` for the workspace predicate on every ledger statement, `observability` for the signal that a mismatch produces, `data-lifecycle-and-privacy` for how long the ledger and the event keys are kept, `decision-records` when the owner settles a provider or a retention period.
