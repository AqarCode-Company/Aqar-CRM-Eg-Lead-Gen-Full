---
name: backend-api
description: Implement or review authenticated Aqar CRM APIs, shared handlers, provider callbacks, assistant tools, or background jobs, and keep identity, authorization and SQL in the one place that owns them.
---
# Backend API

## Purpose and scope

Owns the server path: the adapter, the shared handler behind it, the SQL it runs and the provider call it makes. It does not own the shape of the schema (`database-schema-design`), the isolation model (`tenant-boundaries`), the review of a diff (`code-review`), or the deployment that carries it (`devops-vercel`).

## When to activate

- A new or changed route, adapter, action or shared handler under `api/_lib`.
- A provider callback, webhook or OAuth flow.
- An assistant tool, a job, a cron handler or a scheduled task.
- Any change that reads or writes workspace-owned records.
- A review of any of the above.

## Required investigation

1. Trace the request: the mount in `server.ts`, the adapter under `api/`, the shared handler in `api/_lib`, then PostgreSQL or the provider. Name each hop before changing one.
2. Read the handler you are changing and the generic path it should be using (`api/_lib/db.ts`): allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation, lifecycle-aware delete, audit.
3. Read `docs/architecture/api-contract.md` and `docs/architecture/api-contract.json`, which are generated from `api/_lib/db.ts`; a new action that is not in the contract is a contract change, not an implementation detail.
4. Read the tests that cover the handler, and the negative cases that prove the workspace predicate.
5. For a provider or webhook path, read the signature and state handling that already exists before adding another.
6. For anything touching the schema or a query, load `neon-postgres` and the specialist it routes to.

## Engineering principles

Trace Express `server.ts` or Vercel `api/` adapters through shared `api/_lib/` handlers to PostgreSQL or providers. Keep business logic shared and adapter behavior aligned. Verify Firebase identity server-side, derive workspace identity from the verified principal, and authorize every record and relationship in that workspace. Use existing Zod validation, parameterized SQL, allow-listed identifiers, rate limits, audit events, idempotency and stable API errors.

For callbacks, verify signatures and OAuth state; account for retries, duplicate delivery and ambiguous outcomes. For assistant/tool endpoints, check tool permissions on the server, constrain tool inputs and outputs, and treat retrieved documents, provider responses and user prompts as untrusted data. For jobs and cron handlers, inspect workspace scope, retries, locking, observability and failure recovery. Read `security-review` and `tenant-boundaries` for sensitive changes.

For stateful outbound publishing, claim the row atomically before provider I/O using workspace, expected status and version predicates. Block edits and competing transitions while claimed. A timeout is an ambiguous provider outcome, not proof of failure; retry only after idempotency or reconciliation prevents duplicate side effects.

## Implementation guidelines

### Retry and conflict paths

For retryable handlers, scope result lookups by workspace as well as run/action identifiers; a parent owned by the caller does not make every legacy child row safe. For `ON CONFLICT`, include an ownership predicate on the existing row and never rewrite its workspace from `excluded`. Check `rowCount` before reporting a save or increasing counts, and never return another workspace's prior result.

### Where SQL lives

SQL belongs in `api/_lib` modules, not in route adapters and not in the browser. The generic path (`api/_lib/db.ts`) is the constrained one: allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation, lifecycle-aware delete, audit. A specialized handler that re-implements generic behaviour with fewer checks is a defect. For any schema, migration or query-design question, load `neon-postgres` and the specialist it routes to.

### The central API when several apps call it

The frontend becomes one app with several journeys, deployed as one Vercel project (D-009); the API does not become seven backends. The central Express/Vercel API keeps identity, authorization, validation, SQL and provider calls, and every app reaches it through the same contract.

- **A Next.js route handler is an adapter.** It validates transport input and forwards the credential to the central API; `api/_lib` verifies identity, derives workspace identity, and authorizes the request before dispatch. An adapter may not accept a client workspace ID or make a second authorization decision. Business logic and SQL stay central. A handler that re-implements a shared behaviour with fewer checks is a defect.
- **Identity is verified at every entry point by one server-side owner.** Each app sends its Firebase ID token to the central API; the single server-side verifier in `api/_lib` verifies it on every request and derives workspace identity from the verified principal, never from a body field, header or route segment. `packages/auth` manages client-side Firebase session state only; `packages/tenant-context` carries UI context only. Neither package verifies tokens or grants authorization. An app must not reimplement verification or permission checks.
- **Contracts are published, not copied.** Wire types live in `packages/contracts` and match what `api/_lib` actually returns. An app that keeps a private copy of a response shape drifts silently.
- **Cross-origin access is explicit.** Each app origin is allow-listed for CORS, credentialed requests are configured deliberately (no wildcard origin with credentials), cookies are `Secure`, `HttpOnly` and `SameSite` with a reviewed domain, and each app's auth callback is registered per environment.
- **Webhooks and provider callbacks stay central.** A provider must never need to know which app a record is displayed in. Signature verification, OAuth state, retries and idempotency stay where they are today.
- **Jobs stay central.** Scheduled and background work belongs to the API and the database claim patterns it already uses; an app does not grow its own cron.
- **Preserved per handler:** rate limits, audit rows, idempotency, stable error codes and tenant-qualified writes. Moving a caller is not permission to drop a guard.

### The handler checklist, in order

Work top to bottom. A step that fails stops the change, not the list.

1. **Name the hops.** `rg -n "app\.(post|get|all)\(" server.ts` for the mount, then the adapter under `api/`, then the shared handler in `api/_lib`. Write the four names in the PR body.
2. **Reuse the generic path.** Read the module against `api/_lib/db.ts`: allow-listed tables and columns, server-owned ownership fields, tenant-qualified upserts, relationship validation, lifecycle-aware delete, audit.
3. **Validate at the edge.** The existing Zod schemas validate the body; the adapter passes the credential through unchanged and decides nothing.
4. **Verify identity once, centrally.** `verifyIdToken` in `api/_lib/db.ts` is the only verifier, and the workspace comes from the verified principal - never from the body, a header or a route segment.
5. **Scope every statement.** `workspace_id` in the predicate of every read and write, an ownership predicate on every `ON CONFLICT`, and `rowCount` checked before reporting a save.
6. **Regenerate the contract, then prove no drift.**

   ```bash
   pnpm run contract:api        # writes docs/architecture/api-contract.md and docs/architecture/api-contract.json
   pnpm run contracts:generate  # writes packages/contracts/src/db-actions.ts
   git diff --exit-code docs/architecture/api-contract.md docs/architecture/api-contract.json packages/contracts/src/db-actions.ts
   ```

7. **Typecheck both programs.** `pnpm run typecheck:server` for the server, `pnpm run typecheck` for the client.
8. **Run the narrow suite.** `pnpm run test api/_lib/<handler>.test.ts`.
9. **Prove the tenant case.** `DATABASE_URL="..." pnpm run test:postgres` runs `tests/integration/dbTenantBoundary.postgres.test.ts`: a foreign workspace's identifier must be refused. A new handler that touches a workspace-owned row gets its case there, watched to fail before the fix.
10. **Check the contract against the running app when it changed.** `scripts/rig-up.sh`, then `. /tmp/rig.env`, then `pnpm run contract:verify`.

### Pass or fail

Pass when, on the head being merged: steps 6 and 7 exit 0 with an empty diff; the narrow suite and `pnpm run test:postgres` pass on that head; the tenant case exists for the new path; the contract files and `db-actions.ts` are regenerated rather than hand-edited; and the PR body names the hops.

Fail when any of those ran on an earlier commit, when a zero-row write was reported as a save, when the contract was hand-edited, or when the tenant case was skipped because `DATABASE_URL` was unset.

## Anti-patterns

- Business logic or SQL in a route adapter, or in the browser.
- A specialized handler that re-implements the generic path with fewer checks.
- A workspace id read from the body, a header, a cookie or a route segment.
- A retry that re-reads a result without the workspace and run predicates.
- A timeout on a side-effecting call treated as proof of failure.
- A new action that never reaches `docs/architecture/api-contract.json`.
- A metric label or log line carrying a user id, a workspace id or a customer value.
- A webhook handler that trusts the payload because the provider is trusted.

## Security considerations

Identity, workspace derivation and the adapter's limits are settled in § *The central API when several apps call it*; this section does not restate them. What it adds is the rest of the surface:

- **Every new mount is a new entry point.** `server.ts` mounts, `api/` handlers and `vercel.json` rewrites are the inventory; a route that is not in it is unreviewed, and `security-review` keeps the durable map.
- **Errors are stable and silent about internals.** A code the client can translate and a message for the log; no stack, no SQL, no provider payload, no connection detail in the response.
- **Request size and shape are bounded.** A handler that accepts a body without a limit, or a URL it fetches on the caller's behalf, is an SSRF or a memory exhaustion path; `/api/sheets/fetch` exists and is the shape to copy, not to bypass.
- **Secrets never leave the server.** A provider key, a `DATABASE_URL` or `ASSISTANT_ENCRYPTION_KEY` in a response, a log, a job payload or a client bundle is a confirmed finding.
- **Idempotency is part of the contract.** A duplicate delivery is normal traffic for a webhook and a cron retry; the handler must be safe when it happens twice, not merely when it happens once.
- **A demo workspace is read-only, and the guard belongs where a person can reach.** A module that writes its own statements never passes through the generic write path that refuses a demo workspace, so it calls `assertWritableWorkspace` from `api/_lib/workspaceGuard.ts` before its first write. Whether a path needs the guard is a question about who can reach it: a write a signed-in person can make from a screen needs it; a webhook or ingest path is reached by an external sender, an admin path is gated by the token's scope, and a runtime path is driven by an incoming message, so those are exempt by design and not by omission. When in doubt, ask who presses the button.
- **Untrusted input includes the model.** Retrieved records, provider responses and user prompts are data, and a tool call is an authorization decision made on the server.

## Testing and validation

- The narrowest meaningful check first: the handler's own suite, then the contract check when an action changed.
- Negative cases for the workspace predicate, for a foreign identifier and for a role that may not act.
- For a webhook, a signature failure and a duplicate delivery are both tested.
- For a job, a retry after a partial failure is tested, and the audit row is asserted.
- Report the commands, their results and what was not verified; a preview from an older commit is not evidence about this one.

## Definition of done

- The request path is named hop by hop, and the change sits at the hop that owns the behaviour.
- Identity, workspace derivation and authorization follow § *The central API*; no adapter decides them again.
- SQL is in `api/_lib`, parameterized, allow-listed, tenant-qualified, with the audit row and the ownership predicate where a write needs them.
- Retries and conflicts carry their predicates, and a zero-row result is treated as a refusal rather than a save.
- The contract is regenerated when an action changed, the negative cases pass, and the report says what was not verified.

## Related skills

`tenant-boundaries` for the isolation model, `security-review` for the threat model, `database-schema-design` and `database-migrations` for the schema, `testing-quality` for the suites, `devops-vercel` for the deployment, `neon-postgres` as the database entry point.
