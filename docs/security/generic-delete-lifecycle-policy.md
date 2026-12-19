# Generic delete lifecycle policy (BE-08)

## Purpose

The generic collection-write endpoint must not bypass domain lifecycle, retention, audit, or external-resource cleanup rules. A workspace predicate is necessary for tenant isolation, but it is not sufficient to make permanent deletion safe.

## Policy implemented by the BE-08 branch

| Record class | Generic delete behavior | Rationale |
|---|---|---|
| Tables with an `is_deleted` column | Soft-delete only; set `is_deleted = true`, set `deleted_at` when present, and update `updated_at` when present | Preserve business history and allow restore/retention workflows |
| `saved_views` | Hard-delete allowed and audit recorded | Disposable per-user presentation configuration with no external resource |
| `users` / `workspaces` | Always refused by generic writes | Identity and tenant lifecycle requires a dedicated account/workspace offboarding flow |
| Attachments | Generic delete refused | Storage object cleanup and metadata deletion must be coordinated by a dedicated handler |
| Import batches/rows, audit logs, API tokens, campaign/job history, and other non-soft-delete tables | Generic delete refused unless a dedicated lifecycle handler is explicitly implemented | Preserve traceability, revocation semantics, and referential integrity |

The hard-delete allowlist is intentionally narrow and source-controlled. Adding a collection requires a documented lifecycle decision and regression tests.

## Audit behavior

Every successful generic soft-delete and permitted hard-delete writes an audit row in the same database transaction. Audit records include the authenticated workspace, actor label, entity/table, record ID, action, and minimal lifecycle transition metadata. Repeated soft-delete requests are idempotent and do not create duplicate lifecycle events. Attempts to delete another workspace's row do not mutate it or emit an audit event.

## Transaction and failure semantics

- Lifecycle mutation and its audit insert must execute through the caller's existing transaction.
- If the audit insert fails, the caller's transaction must roll back the lifecycle mutation.
- Missing rows and already-soft-deleted rows are no-ops.
- Cross-workspace identifiers are never resolved outside the authenticated workspace predicate.
- No generic path may physically delete a business record simply because its table lacks an `is_deleted` column.

## Dedicated lifecycle handlers still required

- Account/workspace offboarding, export, retention, and legal hold.
- Attachment deletion coordinated with object storage and orphan cleanup.
- API token revocation (never physical deletion as a substitute for revocation).
- Import batch/row cleanup policy and retention schedule.
- Restore permissions, restore windows, and permanent purge jobs for soft-deleted business records.
- Provider data-deletion fulfillment and evidence tracking.

## Validation

The PostgreSQL tenant-boundary integration suite verifies soft-delete state and timestamp, audit creation, idempotency, workspace isolation, the saved-view hard-delete exception, and refusal for attachments/import history. The PR must also pass full CI, including both TypeScript checks, migration application, PostgreSQL regression suites, style checks, and production client build.

## Operational constraints

No automatic purge or production data mutation is part of this change. Retention periods and legal/compliance deletion obligations must be approved per data class before any purge worker is implemented.
