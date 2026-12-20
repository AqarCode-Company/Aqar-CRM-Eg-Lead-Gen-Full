---
name: database-operations
description: Operate the Aqar CRM database — backup and restore proof, connection and pool failures, monitoring signals, retention, PII and incident steps.
---

# Database operations

What to do when the database is unhealthy, and what to prove before claiming it can be recovered.

## When to use

A backup or restore claim, a connection or pool failure, a rising error rate, a health or readiness question, a data deletion request, a retention or classification question, or an incident that touches persistence.

## When not to use

Deploying or configuring the pipeline (`devops-vercel`), or changing the schema (`database-migrations`).

## The one claim this skill protects

> The policy is not the proof. The restore is.

`docs/backup-restore.md` states it and `scripts/backup-restore-drill.mjs` enforces it: the drill dumps the database, restores into an **empty** database on a **different server**, then compares a row count for every table in `crm` plus a column-by-column spot check of real rows, and prints the wall-clock time of each step and the recovery point.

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

## Connection and pool behaviour

| Signal | Cause | What to do |
| --- | --- | --- |
| `crm_db_errors_total{action="pool"}` rising | Idle client died (restart, failover), or the pool is exhausted | Check whether one handler now opens more concurrent statements per request; the pool is `max: 4` per instance |
| Connect timeouts (10s) | Pool saturated or the host is unreachable | Reduce per-request concurrency first; do not raise the pool blindly, because every instance holds its own four |
| `DATABASE_URL is not set` at boot | Missing configuration | Configuration error, not a database error |
| Rate limiter refusing | `crm.api_rate_limits` missing or the window exhausted | The limiter fails closed by design; a missing table is an error, not a free pass |

A pool `error` event is counted and logged and the client is replaced on the next request. That is degradation, not recovery: the request that hit the dead client still failed.

## Monitoring signals

| Signal | Where |
| --- | --- |
| Request rate, status class, duration per action | `crm_api_requests_total`, `crm_api_duration_seconds` (`api/_lib/metrics.ts`, `docs/observability.md`) |
| Database errors | `crm_db_errors_total` |
| Alert definitions | `ops/alerts.json`, evaluated by `scripts/check-alerts.mjs` |
| Audit trail of writes and deletes | `crm.audit_logs` |
| Schema state | `crm.schema_migrations`; the runner prints `crmTables` |

Labels are bounded on purpose: action name and status class, never a user, a workspace or a path parameter. Keep it that way when adding a metric.

## Data classification and retention

What the schema actually holds:

| Class | Where | Handling |
| --- | --- | --- |
| Contact data (names, phones, emails) | `crm.companies`, `crm.contacts`, `crm.users`, `crm.workspaces` | Personal data. Never copy into tests, fixtures, logs, reports or a commit |
| Conversation content | `crm.channel_messages`, `crm.social_replies`, `crm.assistant_messages`, `crm.comms_events` | Personal data and third-party content. Same rule |
| Credentials and tokens | `crm.assistant_providers` (sealed with `ASSISTANT_ENCRYPTION_KEY`), `crm.api_tokens` (hashed) | Never print, never export. Rotating the encryption key makes stored provider keys unreadable, by design |
| Business records | CRM, competitor, campaign tables | Not secret, still not for public logs |
| Deletion requests | `crm.social_data_deletion_requests` | Handle as a compliance record, not as a row to tidy |

There is **no written retention policy** in this repository. Do not invent one, and do not delete rows on a guess. A retention decision is the user's; a deletion that is already required by a platform (the social data-deletion table) follows its own handler.

## Deletion and cleanup

- Generic hard delete is limited to disposable configuration (`saved_views`); everything else soft-deletes or requires its domain handler. Do not work around that with raw SQL.
- Before any cleanup of historical rows, run the read-only audit (`scripts/audit-tenant-integrity.mjs`) and record its counts. It emits aggregates only, never customer values.
- A cleanup that changes rows is an approved operation with a backup, a dry run, row-count reconciliation and a forward-recovery plan. Not a migration, not a quick `update`.

## Incident steps

1. **Establish scope.** Is it one action, one workspace, or the whole API? `crm_api_requests_total` by action and status answers that.
2. **Check the pool signal.** Rising `crm_db_errors_total{action="pool"}` points at connection loss or exhaustion.
3. **Check the host.** Reachability, and whether the ledger still reads as expected (`select version from crm.schema_migrations order by 1`).
4. **Check for a schema surprise.** A migration applied outside the workflow, or a handler deployed against an older schema.
5. **Protect the data before you fix it.** No repair statements until a backup exists and the audit has run.
6. **Record what you saw** with the numbers, not adjectives, and hand the decision to the user when it involves deleting, restoring over, or repairing live rows.

## Validation

| Claim | Evidence |
| --- | --- |
| A backup exists | The drill's output: source, target, per-table counts, spot-check result, timings |
| A restore works | The same drill, on a target that holds none of the source's data |
| The database is healthy | The metrics and the alert check, with the values |
| A cleanup is safe | Audit counts before and after, plus the backup reference |
| A deletion request was handled | The handler that processed it and the audit row |

## Review checklist

- [ ] No restore claim without a drill run.
- [ ] No backup claim that rests on a Neon branch.
- [ ] No production data in a test, a log line, a report or a commit.
- [ ] No new metric label carrying a user, workspace or path parameter.
- [ ] No cleanup without the audit and a backup reference.
- [ ] No retention policy invented.
- [ ] No credentials in output, and `DATABASE_URL` never printed.

## Common failure modes

- Calling a Neon branch a restore.
- Quoting the backup policy as if it were the recovery test.
- Raising the pool to "fix" exhaustion when the real cause is per-request fan-out.
- Repairing historical rows to make an audit clean, without approval.
- Adding a workspace id to a metric label and multiplying cardinality.
- Deleting rows to satisfy a "tidy up" request that was never a retention decision.

## Related skills

`neon-postgres`, `database-performance`, `database-migrations`, `security-review`, `devops-vercel`.
