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

## Threat modelling before the diff

A review answers "is this change safe". A threat model answers "where can this system be attacked at all". The repository already owns most of that map: `docs/security/non-db-api-endpoints-and-trust-boundaries.md` enumerates the non-database endpoints. Read it and extend it; do not start a parallel inventory.

**Enumerate entry points from the code, not from memory.** The mounts in `server.ts`, the handlers under `api/`, and the rewrites in `vercel.json`: `POST /api/webhooks/resend` (raw body, signature verified), `ALL /api/webhooks/meta` (raw, 2 MB limit), `POST /api/webhooks/telegram`, `POST /api/social/data-deletion` (rate limited, 30 per minute), `POST /api/sheets/fetch`, `ALL /api/db/:action` (the authenticated surface), `ALL /api/channels/feed` (120 per minute), `GET /api/db/website-pricing-public` (public read), `GET /api/health`, `/api/ready`, `/api/metrics`, `GET /api/v1/openapi.json`, and the cron route guarded by `CRON_SECRET`. A new mount is a new entry point and belongs in the model before the diff is reviewed.

**The trust boundaries that exist in this codebase.**

1. **Browser to server.** `src/` is compiled into a bundle; every `VITE_`-prefixed value is public. The only legitimate crossing is an authenticated request to `api/`, carrying a Firebase ID token or an API token as `Authorization: Bearer`.
2. **Server to the identity provider.** `verifyIdToken` (`api/_lib/db.ts:339`) calls the Identity Toolkit lookup. A failure there is an availability path, not a reason to accept an unverified token.
3. **Server to PostgreSQL.** One credential, `DATABASE_URL`, with full rights on the `crm` schema, no row-level security. Isolation is application-enforced plus composite foreign keys, so a handler that skips the workspace predicate is the whole boundary.
4. **Server to providers.** Inbound webhooks (Meta, Resend, Telegram) authenticate by signature or verify token; outbound publishing is a stateful side effect where a timeout is ambiguous, not a failure.
5. **The tenant boundary inside the database.** `workspace_id` plus the composite foreign keys and `WRITE_RELATIONSHIPS` in `api/_lib/db.ts`. The boundary is only as strong as the least scoped write path.
6. **Session against API token.** `TOKEN_SCOPES` in `api/_lib/tokenAuth.ts` gives a token a narrow vocabulary, and a token never decides proposals whatever its scopes. A new endpoint must say which of the two it accepts.
7. **Assistant to the model provider.** Provider keys are sealed with `ASSISTANT_ENCRYPTION_KEY`; prompts, retrieved records and model output are untrusted input, and tools are allow-listed with no default side effect.
8. **Firestore rules.** `firestore.rules` is a second authorization surface with its own 742 lines. A change to application authorization that leaves it untouched is an incomplete change, and vice versa.
9. **Client and server builds.** Two tsconfigs see different files; nothing server-side may be imported into a client module, and a secret that reaches the bundle is a confirmed finding rather than a note.

**Name the assets.** The database credential, the sealed provider keys, other workspaces' rows, issued API tokens, the ability to publish externally or send email as the workspace, deletion capability, and the audit trail itself.

**Record assumptions, not conclusions.** For each boundary write `Assumption: <what you believe>. Falsified if: <what would show it is wrong>. Checked by: <the code path, test or query, or "not checked">.` An assumption with no check is a finding, not a caveat.

**Where the output goes.** A diff-level finding goes in the PR's security section with location, capability, impact and fix. A durable endpoint or boundary map extends `docs/security/non-db-api-endpoints-and-trust-boundaries.md`. A decision that shapes the program goes to the decision log through `decision-records`. A confirmed vulnerability is tracked by the issue that fixes it, never only in the PR that mentions it.

**Do not** apply a generic framework to a boundary this system does not have, or list a threat with no entry point behind it. A model that enumerates what does not exist is as misleading as one that misses what does.
