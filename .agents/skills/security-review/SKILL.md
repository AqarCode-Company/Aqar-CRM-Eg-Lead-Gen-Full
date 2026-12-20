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
