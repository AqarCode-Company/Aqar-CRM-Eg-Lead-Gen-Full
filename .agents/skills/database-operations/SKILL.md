---
name: database-operations
description: Operate the Aqar CRM database - backup and restore proof, connection and pool failures, monitoring signals, retention, PII and incident steps - and say what is proven rather than assumed.
---

# Database operations

## Purpose and scope

What to do when the database is unhealthy, and what to prove before claiming it can be recovered. It owns the operational truth: the restore, the pool, the audit row, the metric, the retention decision and the incident. It does not own deploying or configuring the pipeline (`devops-vercel`), changing the schema (`database-migrations`), or the code that emits a metric (`observability`).

## When to activate

A backup or restore claim, a connection or pool failure, a rising error rate, a health or readiness question, a data deletion request, a retention or classification question, or an incident that touches persistence.

Not for: deploying or configuring the pipeline (`devops-vercel`), or changing the schema (`database-migrations`).

## Required investigation

1. Read `docs/database/backup-restore.md`. It states the policy; the policy is not the proof. Find the record of the last restore that was actually performed, and if there is none, say so before answering any recovery question.
2. Read `api/_lib/db.ts` for the pool configuration and the failure behaviour, and `server.ts` for `/api/health`, `/api/ready` and `/api/metrics`.
3. Read `ops/alerts.json` and `scripts/check-alerts.mjs`: alerts are data evaluated by a script, and the exit code is the signal.
4. Read the rate limiter that is actually in the path (`express-rate-limit` behind `api/_lib/rateLimit.ts`, with `consumeApiRateLimit` and `crm.api_rate_limits`), not the one you expect.
5. Read `docs/database/discovery.md` and `docs/database/documentation-register.md` for the current object inventory and which document is authoritative.
6. For a retention or deletion question, read `firestore.rules` and the classification section below before deciding what may be deleted, because a deletion that reaches a table with a foreign key is a schema decision too.

## Engineering principles

- **A restore is the only proof of recovery.** A backup that has never been restored is a hope with a schedule.
- **The pool is the first suspect.** With `max: 4`, an exhausted pool looks like a slow database, a hung request and a 503 at once.
- **An audit row commits with the change it records.** A handler that bypasses the generic write path writes its own row, in the same transaction.
- **Retention is a decision with an owner.** A column that holds customer content has a stated retention, and the skill says who decided it rather than inferring one.
- **A metric nobody reads is not monitoring.** The signal exists when an alert rule reads it and someone is expected to act.
- **Say what is proven.** The difference between "backups are configured" and "a restore succeeded on this date" is the whole value of this skill.

## The one claim this skill protects

> The policy is not the proof. The restore is.

`docs/database/backup-restore.md` states it and `scripts/backup-restore-drill.mjs` enforces it: the drill dumps the database, restores into an **empty** database on a **different server**, then compares a row count for every table in `crm` plus a column-by-column spot check of real rows, and prints the wall-clock time of each step and the recovery point.

A Neon branch is created from its parent and starts with the parent's data, so restoring into a branch can report matching counts without a restore ever happening. That is why the drill refuses a target on the source's server. Never present a branch as restore evidence.

## Backup and recovery, honestly stated

| Question | Answer today |
| --- | --- |
| Is there a restore drill? | Yes: `node scripts/backup-restore-drill.mjs` |
| Is there a written RPO or RTO? | No. Do not invent one; if a decision needs it, that is a question for the user |
| Is point-in-time recovery documented? | No. The host is Neon; what the plan actually provides must be verified with the provider before any claim |
| Is the drill scheduled? | No. It is a manual script |
| What does the drill prove? | That a dump taken now can be restored into a clean server and compared. It does not prove a restore of a backup taken yesterday, or of the production volume |

When asked whether the database is backed up, answer with what the drill proved and when it last ran. Not with the existence of the script.

## Implementation guidelines

### Connection and pool behaviour

| Signal | Cause | What to do |
| --- | --- | --- |
| `crm_db_errors_total{action="pool"}` rising | Idle client died (restart, failover), or the pool is exhausted | Check whether one handler now opens more concurrent statements per request; the pool is `max: 4` per instance |
| Connect timeouts (10s) | Pool saturated or the host is unreachable | Reduce per-request concurrency first; do not raise the pool blindly, because every instance holds its own four |
| `DATABASE_URL is not set` at boot | Missing configuration | Configuration error, not a database error |
| Rate limiter refusing | `crm.api_rate_limits` missing or the window exhausted | The limiter fails closed by design; a missing table is an error, not a free pass |

A pool `error` event is counted and logged and the client is replaced on the next request. That is degradation, not recovery: the request that hit the dead client still failed.

#### Logging a database failure

`logDbError(context, error)` in `api/_lib/db.ts` is the only way a database error reaches the log, and it emits one line: the context, the redacted fields (`code`, `severity`, `detail`, `hint`, `schema`, `table`, `column`, `constraint`, `routine`, `position`) and the first frames of the stack.

- Never pass the error object itself to `console.error`. `console.error('db api error', action, error)` serialises `message`, `detail` and `hint`, so it writes the failing row's values past the redaction that sits right above it. The stack travels as strings inside the one line instead.
- Redaction covers every string field, including the `String(error)` field, every parenthesised group, every quoted string and every `password=`/`secret=`/`token=` pair. A field added to `dbErrorFields` goes through `redactValues` before it is logged.
- A test that pins the raw object - `toHaveBeenCalledWith('db api error', 'query', error)` - pins the leak. Change the assertion to the redacted shape and say so in the pull request, so nobody reads it as a weakened test.
- One failure, one line. Two lines for one failure means the second one is the leak.

#### Pooling on the host

`DATABASE_URL` points at Neon's pooler, which runs PgBouncer in transaction mode: a server connection goes back to the pool when the transaction ends, so anything that needs one continuous session does not survive. Concretely, session-level advisory locks, `SET`/`RESET`, `PREPARE`/`DEALLOCATE` and `CREATE INDEX CONCURRENTLY` are not available on a pooled connection. That is why the migration runner takes `pg_advisory_xact_lock` (transaction-scoped) and re-checks the version inside the same transaction, and why a handler must not depend on session settings it set earlier. A migration, a backup or a `pg_dump` uses a direct connection, not the pooler. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)

### Audit rows

`crm.audit_logs` answers who changed what. A row that can go missing is worse than no trail at all, because its absence reads as "nothing happened".

- **The change and its audit row commit together.** One checked-out client, `begin`/`commit`, `rollback` on every error including the early-return path. `api/_lib/assistant.ts` minted and revoked `crm.api_tokens` as separate statements until `d2519b2` (PR #170) wrapped each pair in one transaction; a failure between them left a token with no entry, and a request that failed after the insert had already stored the token.
- **A handler that bypasses the generic write path writes its own audit row.** The generic executor records one; a direct `insert` or `update` does not. `e5fe475` added the token lifecycle's rows for that reason, because token mint and revoke had stopped going through the executor.
- **Never put the secret in the row.** The token value and its hash are excluded by name in `changed_fields`.
- **Prove the pairing, not the happy path.** A test that mints a token and then reads the audit row is what makes the transaction rule real; a rollback path that leaves neither row is the other half.

### Rate limiting and static analysis

Two limiters exist, and the code says why each one is shaped the way it is:

| Limiter | Where | Shape |
| --- | --- | --- |
| Per-workspace, database-backed | `consumeApiRateLimit` in `api/_lib/db.ts`, table `crm.api_rate_limits` (migration `0023`, vocabulary extended by `0032`) | Fixed window per `(workspace_id, action)`; the row carries a foreign key to `crm.workspaces` (migration `0031`) |
| Per-instance, in-process | `rateLimit(name, max, windowMs)` in `api/_lib/rateLimit.ts`, applied by `server.ts` | `express-rate-limit`, keyed on the socket address, one store per process, refusals counted in `crm_rate_limited_total{route}` |

- **Provision the tenant before the first limit call.** The limiter row references `crm.workspaces`, so a call made before the workspace row exists fails with `23503`, and every caller turns a limiter failure into a 503. `ensureWorkspaceFor(auth)` runs first in the email, Sheets and `/api/db/*` paths; `tests/db-rate-limit-tenant-order.test.ts` fails if a new call site skips it.
- **Use a library rather than a hand-rolled store.** The in-process limiter is `express-rate-limit` on purpose: a home-made `Map` is invisible to CodeQL's missing-rate-limiting query, so routes that really are limited keep getting flagged, and the store, the window arithmetic and IPv6 handling are the parts people get wrong. If a limiter is ever hand-rolled again, record the route, the limiter and its window beside the finding instead of dismissing it.
- **A limiter that fails closed is correct.** A missing `crm.api_rate_limits` table is an error to fix, not a reason to serve the request.

### Monitoring signals

| Signal | Where |
| --- | --- |
| Request rate, status class, duration per action | `crm_api_requests_total`, `crm_api_duration_seconds` (`api/_lib/metrics.ts`, `docs/deployment/observability.md`) |
| Database errors | `crm_db_errors_total` |
| Alert definitions | `ops/alerts.json`, evaluated by `scripts/check-alerts.mjs` |
| Audit trail of writes and deletes | `crm.audit_logs` |
| Schema state | `crm.schema_migrations`; the runner prints `crmTables` |

Labels are bounded on purpose: action name and status class, never a user, a workspace or a path parameter. Keep it that way when adding a metric.

### Data classification and retention

What the schema actually holds:

| Class | Where | Handling |
| --- | --- | --- |
| Contact data (names, phones, emails) | `crm.companies`, `crm.contacts`, `crm.users`, `crm.workspaces` | Personal data. Never copy into tests, fixtures, logs, reports or a commit |
| Conversation content | `crm.channel_messages`, `crm.social_replies`, `crm.assistant_messages`, `crm.comms_events` | Personal data and third-party content. Same rule |
| Credentials and tokens | `crm.assistant_providers` (sealed with `ASSISTANT_ENCRYPTION_KEY`), `crm.api_tokens` (hashed) | Never print, never export. Rotating the encryption key makes stored provider keys unreadable, by design |
| Business records | CRM, competitor, campaign tables | Not secret, still not for public logs |
| Deletion requests | `crm.social_data_deletion_requests` | Handle as a compliance record, not as a row to tidy |

There is **no written retention policy** in this repository. Do not invent one, and do not delete rows on a guess. A retention decision is the user's; a deletion that is already required by a platform (the social data-deletion table) follows its own handler. The register that records a proposed period per table, the personal-data inventory by column and the deletion and restore procedures is [`docs/security/data-lifecycle-register.md`](../../../docs/security/data-lifecycle-register.md), owned by `data-lifecycle-and-privacy`; this skill still owns the restore that makes the register's backup rule necessary.

### Deletion and cleanup

- Generic hard delete is limited to disposable configuration (`saved_views`); everything else soft-deletes or requires its domain handler. Do not work around that with raw SQL.
- Before any cleanup of historical rows, run the read-only audit (`scripts/audit-tenant-integrity.mjs`) and record its counts. It emits aggregates only, never customer values.
- A cleanup that changes rows is an approved operation with a backup, a dry run, row-count reconciliation and a forward-recovery plan. Not a migration, not a quick `update`.

### Incident steps

1. **Establish scope.** Is it one action, one workspace, or the whole API? `crm_api_requests_total` by action and status answers that.
2. **Check the pool signal.** Rising `crm_db_errors_total{action="pool"}` points at connection loss or exhaustion.
3. **Check the host.** Reachability, and whether the ledger still reads as expected (`select version from crm.schema_migrations order by 1`).
4. **Check for a schema surprise.** A migration applied outside the workflow, or a handler deployed against an older schema.
5. **Protect the data before you fix it.** No repair statements until a backup exists and the audit has run.
6. **Record what you saw** with the numbers, not adjectives, and hand the decision to the user when it involves deleting, restoring over, or repairing live rows.

## Anti-patterns

- Calling a Neon branch a restore.
- Quoting the backup policy as if it were the recovery test.
- Raising the pool to "fix" exhaustion when the real cause is per-request fan-out.
- Repairing historical rows to make an audit clean, without approval.
- Adding a workspace id to a metric label and multiplying cardinality.
- Deleting rows to satisfy a "tidy up" request that was never a retention decision.
- A token or credential change committed before its audit row, so the trail has a hole exactly where it matters most.
- Dismissing a rate-limiting finding as a false positive without recording which limiter covers the route.

## Security considerations

- The database holds customer records. A log line, a metric label or an alert message that carries a name, a phone number, an email or a deal value is a disclosure with a retention period nobody chose.
- `/api/metrics` is not public: it answers behind `METRICS_TOKEN` or a loopback caller and returns 401 otherwise. Widening that is a security change.
- The restore path is the highest-privilege operation in the repository. A restore performed against the production database destroys what it overwrites, so a drill runs against a disposable target and the target is named before it starts.
- A deletion request is executed through the product's delete path, not with ad-hoc SQL against production. A hard delete that skips the audit row removes the record and the evidence that it was removed.
- Never paste a connection string, a credential or a customer row into an incident note, a PR or a chat message. The incident record cites the object and the time, not the data.
- An alert that pages on a threshold nobody agreed to is worse than no alert: it trains the responder to ignore the channel.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| A backup exists | The drill's output: source, target, per-table counts, spot-check result, timings |
| A restore works | The same drill, on a target that holds none of the source's data |
| The database is healthy | The metrics and the alert check, with the values |
| A cleanup is safe | Audit counts before and after, plus the backup reference |
| A deletion request was handled | The handler that processed it and the audit row |

- The restore drill is recorded with its date, its target and what was verified afterwards; without that record the recovery answer is "not proven".
- `node scripts/check-alerts.mjs` evaluates the rules against the current data and its exit code is the result.
- `/api/ready` returns 200 or 503 and records `crm_ready_duration_seconds` and `crm_ready_checks_total{outcome}`; a readiness change is verified against both outcomes.

## Definition of done

The operation is done when the evidence exists and is recorded, and every box below is true.

- [ ] No restore claim without a drill run.
- [ ] No backup claim that rests on a Neon branch.
- [ ] No production data in a test, a log line, a report or a commit.
- [ ] No new metric label carrying a user, workspace or path parameter.
- [ ] No cleanup without the audit and a backup reference.
- [ ] No change that writes an audit row can commit without it: same transaction, rollback on every error path.
- [ ] No write made before the handler (limiter, audit, metric) runs before the tenant row exists.
- [ ] No retention policy invented.
- [ ] No credentials in output, and `DATABASE_URL` never printed.

## External references

- A branch is a copy-on-write clone that starts with its parent's data, so matching counts on a branch prove nothing about a restore. [Neon branching](https://neon.com/docs/introduction/branching)
- Pooler behaviour: PgBouncer in transaction mode, and what does not survive it. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)
- Staged constraints and the locks they take, which is the tool for tightening a table without an outage. [PostgreSQL 16, ALTER TABLE](https://www.postgresql.org/docs/16/sql-altertable.html)

## Related skills

`neon-postgres`, `database-performance`, `database-migrations`, `security-review`, `devops-vercel`.
