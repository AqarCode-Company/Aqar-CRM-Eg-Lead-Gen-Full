# Social Publishing — Atomic Claim Protocol

## Problem

The cron due-list is only a snapshot. A post can be rejected, rescheduled, edited, or claimed by a manual publish request after the due-list query but before the provider call. Reloading by ID alone does not make the post eligible.

## State transition

The publisher now uses a guarded transition:

`approved | scheduled → publishing → published | failed`

- Manual publish may claim an approved or scheduled post.
- The timer may claim only a scheduled post whose `scheduled_at <= now()`.
- The row is reloaded before the claim. The publisher rechecks the current status and due time.
- The claim is a conditional `UPDATE` requiring the expected status and PostgreSQL `xmin` row version. A concurrent edit, reject, reschedule, or second publisher changes the row version/status and causes the claim to affect zero rows.
- Only the winner calls the external provider.
- The result transition to `published` or `failed` is conditional on the row still being `publishing`.

## Concurrent actions

While a post is `publishing`, edit, approve, reject, and reschedule operations refuse to change it. This prevents a user action from being overwritten by a provider response after the external publish has started.

The `publishing` state is localized in English and Arabic.

## Failure and recovery

Provider failures transition the claimed row to `failed`. A row that remains `publishing` after a process interruption must be reconciled against the provider before retrying. The system deliberately does not auto-retry an ambiguous provider outcome, because doing so could publish the same content twice.

A future durable outbox/provider-idempotency implementation can add automated recovery without weakening the at-most-one active claim.

## Regression coverage

- A due-list row rejected after selection is skipped.
- A due-list row rescheduled into the future is skipped.
- A row whose claim is lost to another actor is not sent to the provider.
- A manual publish whose row version changes before claim returns HTTP 409 and does not call the provider.
- Missing connected-account rows are failed only if the row is still scheduled and due.
