---
name: security-review
description: Review a focused code change for exploitable application security issues and evidence-backed fixes.
---
# Security Review
Inspect the requested diff plus callers, config, middleware and tests. Trace attacker-controlled input to the sensitive operation and verify validation/protections before reporting. Cover authz/IDOR, injection, XSS, SSRF, CSRF, uploads, secrets, webhooks, OAuth state, rate limits, races, business logic, error leakage, supply chain, and prompt injection when relevant. Report confirmed findings with severity, location, attacker capability, impact, evidence and fix; mark unclear items for verification. Do not report theoretical style issues or attack live systems; use only local/authorized test environments.
