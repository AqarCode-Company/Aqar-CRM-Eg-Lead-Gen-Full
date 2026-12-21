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

## The central API when several apps call it

The frontend becomes seven deployments; the API does not become seven backends. The central Express/Vercel API keeps identity, authorization, validation, SQL and provider calls, and every app reaches it through the same contract.

- **A Next.js route handler is an adapter.** It validates transport input and forwards the credential to the central API; `api/_lib` verifies identity, derives workspace identity, and authorizes the request before dispatch. An adapter may not accept a client workspace ID or make a second authorization decision. Business logic and SQL stay central. A handler that re-implements a shared behaviour with fewer checks is a defect.
- **Identity is verified at every entry point by one server-side owner.** Each app sends its Firebase ID token to the central API; the single server-side verifier in `api/_lib` verifies it on every request and derives workspace identity from the verified principal, never from a body field, header or route segment. `packages/auth` manages client-side Firebase session state only; `packages/tenant-context` carries UI context only. Neither package verifies tokens or grants authorization. An app must not reimplement verification or permission checks.
- **Contracts are published, not copied.** Wire types live in `packages/contracts` and match what `api/_lib` actually returns. An app that keeps a private copy of a response shape drifts silently.
- **Cross-origin access is explicit.** Each app origin is allow-listed for CORS, credentialed requests are configured deliberately (no wildcard origin with credentials), cookies are `Secure`, `HttpOnly` and `SameSite` with a reviewed domain, and each app's auth callback is registered per environment.
- **Webhooks and provider callbacks stay central.** A provider must never need to know which app a record is displayed in. Signature verification, OAuth state, retries and idempotency stay where they are today.
- **Jobs stay central.** Scheduled and background work belongs to the API and the database claim patterns it already uses; an app does not grow its own cron.
- **Preserved per handler:** rate limits, audit rows, idempotency, stable error codes and tenant-qualified writes. Moving a caller is not permission to drop a guard.
