# Security Overview

- **Status:** Implemented
- **Audience:** Security Reviewers, Engineers

## Authentication & Authorization

- **Identity:** Firebase Authentication establishes user identity on the client.
- **API Verification:** Every protected API endpoint in `api/` verifies the Firebase ID token (`Authorization: Bearer <token>`) server-side.
- **Workspace Isolation:** The server derives `ownerId` / workspace scope from the verified token and scopes all PostgreSQL queries to that workspace.
- **Rate Limiting:** Outbound integration actions pass through a shared limiter keyed by workspace, implemented in `db/migrations/0023_api_rate_limits.sql` and API middleware. The Node adapter also applies per-instance fixed-window limits to the production SPA fallback, keyed on the caller's address. Public channel calendar feed reads use an additional shared PostgreSQL workspace limit after feed-token resolution; see [API conventions](../architecture/api-contract-conventions.md#rate-limits).

## Secrets Management

- Never commit `.env`, service-account JSON files, API keys, or production customer data.
- Server-only secrets (`DATABASE_URL`, `FIREBASE_API_KEY`, `GEMINI_API_KEY`, `TAVILY_API_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`) must never use the `NEXT_PUBLIC_` prefix.

## Related Documentation

- [BE-05 generic write relationship integrity](./generic-write-relationship-integrity.md)
- [Action-level authorization matrix](./action-level-authorization-matrix.md)
- [Backend referential-integrity audit](./backend-referential-integrity-audit.md)

`firebase/firestore.rules` is the repository's Firebase rules source and is linted by CI. It does not replace authorization in the authenticated CRM API or PostgreSQL layer.
