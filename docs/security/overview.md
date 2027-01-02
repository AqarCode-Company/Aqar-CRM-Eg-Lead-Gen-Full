# Security Overview

- **Status:** Baseline controls are implemented; full action-by-action and endpoint verification is tracked in [Issue #18](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/18). Do not treat this overview as a certification that every specialized handler has been audited.

## Authentication & Authorization

- **Identity:** Protected workspace API calls use a server-verified Firebase ID token or an explicitly scoped aqc_ API token. API tokens are workspace-bound, limited to server-owned action/collection allow-lists, denied generic writes and privileged administration, immediately revocable, and expire after 90 days. Pre-existing tokens receive a one-time 90-day grace period from migration 0085_api_token_expiry.sql.
- **Provider/system entry points:** Webhooks, OAuth callbacks, scheduled jobs and public channel feeds use their own signature, one-time state, secret or opaque feed-token boundary; they are not interchangeable with a signed-in browser session.
- **Workspace isolation:** Generic CRUD applies trusted workspace predicates. Specialized handlers and linked-record joins require the per-action evidence and negative tests recorded in the authorization matrix; a shared authentication check alone is not proof of object-level authorization.
- **Rate limiting:** Shared PostgreSQL fixed-window limits protect outbound integration actions (including website checks, provider-backed web search, manual channel sync and communications writes) and authenticated email/Sheets calls. Public channel feed reads use a shared workspace limit after a valid feed token resolves. Shared HMAC-pseudonymized PostgreSQL IP limits now run before authentication on Vercel handlers and Express routes, with route-specific thresholds; only an HMAC of the client IP is persisted. `API_RATE_LIMIT_SECRET` may override the HMAC key; otherwise `DATABASE_URL` is used. Continue validating trusted platform headers and calibrating thresholds from production telemetry. User-supplied outbound URL fetches use `safeFetch.ts`: all DNS answers are checked, private/reserved results are rejected, the socket is pinned to the validated address, TLS SNI/Host remain the original hostname, and redirects are revalidated hop by hop. This covers custom AI providers, Google Sheets exports, website checks, inbound calendar feeds, skill imports and web enrichment. Outbound channel feed tokens are now stored as SHA-256 digests and revealed only on create/rotate; rolling back migration 0091 revokes existing feed URLs, which owners must rotate. Sync-lock/idempotency regression coverage remains open.
- **Ingress:** The shared Vercel DB-action JSON reader is capped at 8 MiB; Resend webhook bodies are capped at 256 KiB; Meta webhook and data-deletion bodies are capped at 2 MiB. Express body-parser errors are returned through a sanitized error contract.

## Secrets Management

- Never commit .env, service-account JSON files, API keys, or production customer data.
- Server-only secrets (DATABASE_URL, optional API_RATE_LIMIT_SECRET, FIREBASE_API_KEY, GEMINI_API_KEY, TAVILY_API_KEY, RESEND_API_KEY, RESEND_WEBHOOK_SECRET) must never use the NEXT_PUBLIC_ prefix.
- API token plaintext is returned once at mint time; only its SHA-256 hash and display prefix are stored, and migration 0093 enforces global uniqueness of non-null token hashes. Provider credentials are sealed server-side and never returned to the browser.

## Related Documentation

- [BE-05 generic write relationship integrity](./generic-write-relationship-integrity.md)
- [Action-level authorization matrix](./action-level-authorization-matrix.md)
- [Non-DB endpoint inventory and trust boundaries](./non-db-api-endpoints-and-trust-boundaries.md)
- [Backend referential-integrity audit](./backend-referential-integrity-audit.md)

firebase/firestore.rules is the repository's Firebase rules source and is linted by CI. It does not replace authorization in the authenticated CRM API or PostgreSQL layer.