---
name: security-review
description: Review a focused Aqar CRM change for exploitable application, tenant-isolation, assistant, and supply-chain risks.
---
# Security Review
Inspect the requested change plus callers, authorization matrix, schema, middleware, configuration and relevant tests. Trace attacker-controlled input to sensitive operations and verify protections before reporting. Cover authentication versus authorization, IDOR, SQL injection, XSS, SSRF, CSRF, uploads, secrets, webhooks, OAuth state, rate limits, races, business logic, error leakage and supply-chain risks.

For AI assistant features, treat prompts, imported records, retrieved content and provider output as untrusted; verify server-side authorization for every tool, constrain data returned to the current workspace, and check for prompt injection paths. Report confirmed findings with severity, location, attacker capability, impact, evidence and fix; mark uncertain items for verification. Do not test live systems; use only local or authorized environments.

For stateful external publishing, inspect atomic claims, workspace/status/version predicates, and whether edits or competing transitions can race with the provider call. Treat prompt and provider output as untrusted; a timeout may mean the provider completed the side effect. Require idempotency or reconciliation before retrying, and verify ambiguous outcomes do not cause duplicate publishing.


## Nested records and upserts
Trace authorization through child rows, joins, webhook updates and conflict handlers. A workspace-scoped parent does not prove that its children or joined records belong to that workspace. Check that `ON CONFLICT` cannot reassign ownership, that every side-effect update repeats the workspace and parent predicates, and that historical cross-workspace rows are not exposed or processed.

## Database-specific security

The database has one credential. `DATABASE_URL` carries full rights on the `crm` schema, there is no per-tenant database role and no row-level security: isolation is application-enforced plus composite foreign keys. Treat the credential as the highest-value secret in the system. `ASSISTANT_ENCRYPTION_KEY` seals provider keys at rest, and rotating it makes the stored keys unreadable by design.

Personal data lives in `crm.companies`, `crm.contacts`, `crm.users`, `crm.workspaces`, and third-party content in `crm.channel_messages`, `crm.social_replies`, `crm.assistant_messages` and `crm.comms_events`. It must not reach a test, a fixture, a log line, a report or a commit. Deletion requests have their own table and handler; a raw `delete` is not a deletion path.

Check, in a diff: values bound not interpolated; identifiers from the allow-list; the upsert's ownership predicate present; the audit row written; no new metric label carrying a user or workspace; no credential in output. Route the isolation half to `tenant-boundaries` and the schema half to `database-schema-design`.

## Application and deployment boundaries

When the change adds an app, a route handler, a shared package or a deployment, review the boundary itself, not only the feature:

- **Server-only code cannot cross into the client.** Secrets live in variables without the public prefix; a server module imports `server-only`; a key, service credential or database URL in a client bundle is a confirmed finding, not a note.
- **A route handler and a server action are public endpoints.** Validate input with the existing schemas, pass the Firebase ID token to the shared handler in `api/_lib` where the single server-side verifier decides identity and workspace, and check for CSRF on cookie-based mutations. The handler neither verifies the token nor decides the workspace. Middleware is routing, not authorization: it can be bypassed by calling the API directly.
- **Return URLs are validated.** Cross-app navigation checks the destination against an allow-list of app hosts; an unvalidated `returnUrl` is an open redirect, and a token in a query string is a leak in every proxy log on the way.
- **Cross-subdomain sessions are deliberate.** A cookie scoped to a parent domain is shared by every app on it. Review the domain, `SameSite`, `Secure` and expiry, and never widen a cookie's scope to make a handoff convenient.
- **Preview deployments are not production.** Preview hosts get their own credentials and their own auth callbacks, never production secrets and never a registered production callback.
- **Shared packages are a supply-chain surface.** One package now ships to seven apps: review its dependency additions, keep the lockfile and the vendored SheetJS tarball intact, and check that a new dependency is not a duplicate of one already trusted.
- **Enforce authorization where the data is read.** A check in the UI, in a layout, or in one app does not protect the same records from another app or from a direct API call.
