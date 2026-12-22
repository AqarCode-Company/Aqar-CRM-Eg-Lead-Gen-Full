# #20 — A written boundary contract that matches the code

Closes #20.

## What was there before

`api/_lib/openapiSpec.ts` described a REST API that does not exist: `GET /companies`,
`PATCH /opportunities/{id}`, `GET /companies/{id}/contacts`, `POST /imports/{id}/undo`, an
`ErrorResponse` with `message_ar` and `message_en`, and the line "backed by Firebase Firestore &
Firebase Auth". Every read and write in the product goes through one authenticated action endpoint
over PostgreSQL. A client building against that document would have failed on its first call, and the
document was served at `/api/v1/openapi.json` as if it were true.

## What it is now

**Generated.** `bun run contract:api` (`scripts/generate-api-contract.mjs`) reads `api/_lib/db.ts`
and writes `docs/architecture/api-contract.md` and `docs/architecture/api-contract.json`: every action the endpoint answers
(**124**), the handler behind it, its auth rule, its request body fields and types where they are
declared, the statuses the code returns, the **32** collections the generic actions accept with their
scope, and the **11** HTTP routes as they are mounted. `api/_lib/dbActions.ts` carries the action list
for the served document, and `api/_lib/dbActions.test.ts` fails when it stops matching the switch in
`db.ts`.

**Hand-written where it is convention, not type.** `docs/architecture/api-contract-conventions.md`: the endpoint
shape, both kinds of bearer token and every 401/403 body, workspace scoping (and why another
workspace's record answers 404 rather than 403), the response envelope per action family, the error
table with the one fixed 500 body, keyset pagination, the write transaction with audit and soft
delete, last-write-wins concurrency, rate limits, and versioning.

**Verified against the running app.** `bun run contract:verify` (`scripts/verify-api-contract.mjs`)
calls the app and asserts what the documents say. Ten assertions, all passing:

```
ok   an unauthenticated call is 401 with the documented message — 401 {"error":"Authentication required."}
ok   an invalid token is 401 "Invalid or expired session." — 401 {"error":"Invalid or expired session."}
ok   an unknown action is 404 "Unknown action: <name>" — 404 {"error":"Unknown action: this-action-does-not-exist"}
ok   GET on the action endpoint is 405 "Use POST." — 405 {"error":"Use POST."}
ok   query answers 200 with {docs:[{id,data}]} — 200 keys=docs
ok   an unknown collection is refused — 400 {"error":"Unknown collection: pg_catalog"}
ok   companies-page answers 200 with {items:[...]} — 200 keys=items,totalCount,page,pageSize,hasMore,nextCursor
ok   the OpenAPI document describes POST /api/db/{action} — status 200
ok   the OpenAPI document no longer describes an API that does not exist — no Firestore, no PATCH routes
ok   every sampled action in the generated document exists in the app — 12 actions sampled
```

## The bug the verification found

`GET /api/db/query` answered **200 with the SPA's HTML**. The Express adapter mounted the action
endpoint with `app.post`, so a GET fell through to the single-page-app catch-all: a wrong request
looked like a working page. The Vercel adapter has always answered 405 there. `server.ts` now mounts
`app.all` and answers `405 {"error":"Use POST."}`, so the two adapters agree, and the assertion above
is what holds it.

## What this does not do

It does not restructure the API into resources. The issue asks for the surface as it behaves, and the
surface is one action endpoint; inventing a REST layer to match a document would have been the tail
wagging the dog. The typed DTO work the issue also mentions is partly in place already (zod at the
competitor and ICP boundaries, `WriteOp` and the query body interfaces) and partly not; that is a
refactor with its own risk, not a documentation task, and it is not pretended here.
