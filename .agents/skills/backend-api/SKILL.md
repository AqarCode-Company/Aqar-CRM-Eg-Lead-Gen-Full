---
name: backend-api
description: Implement or review authenticated Aqar CRM APIs, shared handlers, provider callbacks, assistant tools, or background jobs.
---
# Backend API
Trace Express `server.ts` or Vercel `api/` adapters through shared `api/_lib/` handlers to PostgreSQL or providers. Keep business logic shared and adapter behavior aligned. Verify Firebase identity server-side, derive workspace identity from the verified principal, and authorize every record and relationship in that workspace. Use existing Zod validation, parameterized SQL, allow-listed identifiers, rate limits, audit events, idempotency and stable API errors.

For callbacks, verify signatures and OAuth state; account for retries, duplicate delivery and ambiguous outcomes. For assistant/tool endpoints, check tool permissions on the server, constrain tool inputs and outputs, and treat retrieved documents, provider responses and user prompts as untrusted data. For jobs and cron handlers, inspect workspace scope, retries, locking, observability and failure recovery. Read `security-review` and `tenant-boundaries` for sensitive changes.

For stateful outbound publishing, claim the row atomically before provider I/O using workspace, expected status and version predicates. Block edits and competing transitions while claimed. A timeout is an ambiguous provider outcome, not proof of failure; retry only after idempotency or reconciliation prevents duplicate side effects.


## Retry and conflict paths
For retryable handlers, scope result lookups by workspace as well as run/action identifiers; a parent owned by the caller does not make every legacy child row safe. For `ON CONFLICT`, include an ownership predicate on the existing row and never rewrite its workspace from `excluded`. Check `rowCount` before reporting a save or increasing counts, and never return another workspace's prior result.

## Where SQL lives

SQL belongs in `api/_lib` modules, not in route adapters and not in the browser. The generic path (`api/_lib/db.ts`) is the constrained one: allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation, lifecycle-aware delete, audit. A specialized handler that re-implements generic behaviour with fewer checks is a defect. For any schema, migration or query-design question, load `neon-postgres` and the specialist it routes to.
