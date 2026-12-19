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
