# API contract: the conventions

The generated half is [`api-contract.md`](./api-contract.md): every action, its inputs and its
statuses, read out of `api/_lib/db.ts` by `pnpm run contract:api`. This file is the other half — the
rules that are conventions rather than types, and that a client has to know and a generator cannot
see. Written by hand, kept honest by `pnpm run contract:verify`, which calls the running app and
asserts the behaviour described here.

## One endpoint, many actions

The application is not a REST API with a path per resource. Everything a client does to CRM data goes
through `POST /api/db/<action>` with a JSON body. An action the server does not know is `404` with
`{"error":"Unknown action: <name>"}`; there is no discovery endpoint and no partial match.

`GET /api/db/<action>` is `405` with `{"error":"Use POST."}`. The one exception is
`GET /api/db/website-pricing-public`, which is public and read-only.

## Authentication

Every action except the public ones requires `Authorization: Bearer <token>`, and there are two kinds:

- **A Firebase ID token** from the signed-in user. The server verifies it against Google Identity
  Toolkit (or the Auth emulator in local work) with `accounts:lookup`, so nothing trusts the payload
  of the token. An unverified email is refused with `403` — a verified identity is a boundary, not a
  preference.
- **An API token** (`aqc_...`) minted by `api-token-mint`, limited to the actions and scopes recorded
  on the token. A token that is not allowed an action gets `403` from the token layer, not from the
  action.

| Situation | Status | Body |
| --- | --- | --- |
| No `Authorization` header | 401 | `{"error":"Authentication required."}` |
| Malformed or expired token | 401 | `{"error":"Invalid or expired session."}` |
| Verified user with an unverified email | 403 | `{"error":"Verify your email address to continue."}` |
| Identity provider unreachable | 503 | `{"error":"Authentication service is temporarily unavailable."}` |

Two actions are the exception in the other direction: `chatbot-*` refuse an API token and need a
signed-in session, and `assistant-propose` is submitted *with* an API token. The generated table
marks both.

## Workspace scoping

The workspace is the verified user's id. It is never read from the request body: a collection scoped
to `workspace_id` is filtered by it on read and written with it on write, and a record belonging to
another workspace answers `404`, not `403`, so the API does not confirm that an id exists somewhere
else. `ownerId` in a document is the workspace column.

## The response envelope

There is no single envelope; each family of action answers with the shape its screen needs. What is
uniform is that every response is JSON, and that a failure is `{"error": "..."}` with an optional
machine-readable `{"code": "..."}` that the interface translates.

| Action family | Success body |
| --- | --- |
| `query` | `{ "docs": [ { "id", "data" } ] }` |
| `companies-page`, `contacts-page`, `competitors-page`, `prospects-list` | `{ "items": [...], "nextCursor": ... }` |
| `get` | `{ "id", "data" }`, or `404` when the row is not in this workspace |
| `count` | `{ "count": <number> }` |
| `write` | `{ "ok": true, "count": <number of operations applied> }` |
| `board`, `dashboard`, `*-overview`, `market-insights` | the screen's own aggregate shape, documented per action in the generated table |

## Errors

| Status | Meaning | `code` |
| --- | --- | --- |
| 400 | The request is wrong: unknown field, unknown collection, bad value | varies (`DbError` carries the message) |
| 401 / 403 / 405 | See authentication above | — |
| 404 | Unknown action, or a record outside this workspace | — |
| 500 | An unexpected failure. The body is always `{"code":"unexpected","error":"An unexpected error occurred. Please try again later."}` — provider and framework messages never reach the client | `unexpected` |
| 503 | A dependency is down (identity provider, database for the public pricing read) | `unavailable` |

## Pagination

Page actions take `limit` and a keyset cursor, not an offset. The cursor is opaque: send back the
`nextCursor` the previous page returned, as `startAfter`. Keyset means a row inserted between two
pages does not shift the window and nothing is duplicated or skipped. The maximum limit is 5000 rows
per request; the default is the screen's page size, not the maximum.

## Writes

`write` takes `{"ops":[{ "op": "set" | "update" | "delete", "collection", "id", "data" }]}` and runs
every operation in **one transaction**: either all of them land or none does. Inside it, an audit row
is written for the change, and a `delete` is a soft delete (`deleted_at`), which is why a deleted
company can be restored. An approved assistant proposal runs through the same executor inside its own
transaction, so a proposal cannot write something a human could not.

There is no idempotency key. `set` with an explicit `id` is the idempotent form: send the same id
twice and the second write replaces the first rather than creating a second row. A `set` without an
id creates a row and is not repeatable.

## Concurrency

Last write wins. There is no row version and no conditional update, so two clients editing the same
record both succeed and the later one is what remains. The interface protects against this in the
browser (a sequence guard drops superseded responses, and dialogs re-read before saving), but the API
itself does not refuse a stale write. A client that needs to detect it has to compare the record it
read with the record before writing.

## Rate limits

Outbound integration actions (email, sheets, assistant providers) pass through a shared limiter keyed
by workspace; over the limit is `429`. Reads and writes to the CRM itself are not rate limited by the
application: the database pool is the real ceiling, and it is bounded.

Two routes are limited in the Node adapter (`server.ts`) by a fixed window keyed on the caller's
address: `/api/channels/feed`, which any method reaches, at 120 requests a minute, and the SPA fallback
in production at 600 a minute. Both answer `429` with a `Retry-After` header and increment
`crm_rate_limited_total`. Each instance keeps its own window, so the ceiling is per instance rather
than global, and the Vercel functions do not run this middleware.

## Versioning

`/api/v1/openapi.json` is the machine-readable description of this surface. Actions are added, never
re-shaped: a field is added rather than renamed, and an action that is replaced keeps answering until
its screens are gone. The document is generated from the same source as `api-contract.md`, so it
cannot drift the way its predecessor did.

## Verifying it

```bash
scripts/rig-up.sh
. /tmp/rig.env
pnpm run contract:verify
```

`scripts/verify-api-contract.mjs` calls the running app and asserts what this file says: the 401s, the
404 for an unknown action, the 405 for the wrong method, the envelope of a real read, the rejection of
an unknown collection, and that the served OpenAPI document describes `POST /api/db/{action}`. It
reads the generated `docs/architecture/api-contract.json` for the action names, so it fails when the code and the
document disagree.
