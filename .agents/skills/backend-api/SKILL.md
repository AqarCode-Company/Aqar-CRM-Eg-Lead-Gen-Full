---
name: backend-api
description: Implement or review authenticated Aqar CRM APIs, shared handlers, provider callbacks, or server behavior.
---
# Backend API
Trace Express server.ts or Vercel api/ through shared api/_lib handlers to persistence/providers. Keep business logic shared so adapters agree. Verify Firebase ID tokens server-side; identity is not authorization. Enforce workspace, record, role and ownership rules. Use existing Zod validation, parameterized SQL, allow-listed identifiers, rate limits, audit events, idempotency and stable errors. Check webhook signatures, OAuth state, retries and ambiguous outcomes when relevant. Read security-review and tenant-boundaries for sensitive changes.
