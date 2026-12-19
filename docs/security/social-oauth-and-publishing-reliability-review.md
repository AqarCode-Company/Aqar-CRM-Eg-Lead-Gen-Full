# Social OAuth and Publishing Reliability Review

**Baseline:** `main` @ `23d1d6a63ebe9d2968aeb875df3b84b81b19f357`  
**Files reviewed:** `api/_lib/socialAccounts.ts`, `socialWebhooks.ts`, `socialPublish.ts`, `socialCron.ts`, `socialGraph.ts`, `api/social/oauth.ts`, `api/cron/social.ts`, `api/_lib/socialCron.test.ts`.  
**Scope:** static code-path review. No live Meta credentials, external publishing, DB mutation or production behavior change was performed.

## 1. OAuth lifecycle: verified behavior

### Start

- The authenticated DB action calls `oauthStart(user, body)`.
- If an account ID is supplied, it is loaded with both `id` and `workspace_id = user.uid`; an account from another workspace is not accepted.
- State contains workspace ID, account ID (or `new`), timestamp and dropped-scope list, signed with HMAC-SHA256 under `META_APP_SECRET`.
- The browser is redirected to Meta with the signed state and required scopes.

### Callback

- `GET /api/social/oauth` calls `handleMetaOauth`.
- `handleMetaOauth` handles provider error/cancel, requires code and state, and delegates to `completeOAuth`.
- `readOAuthState` checks HMAC and rejects state older than ten minutes.
- `completeOAuth` checks encryption configuration before exchanging the code, exchanges short-lived then long-lived user token, lists managed pages and seals page tokens before persistence.
- Account upsert keys include workspace, platform and external provider ID. Public account projection omits token ciphertext.
- Scope refusal can retry after dropping only scopes named by Meta and recognized in the app's required-scope list.

## 2. OAuth findings

| ID | Finding | Evidence | Risk | Required remediation |
|---|---|---|---|---|
| OAUTH-01 | State is signed and time-limited, but not one-time | `readOAuthState` is pure HMAC + age check; no nonce store/consume | A captured callback state can be replayed within its validity window; OAuth authorization code reuse may limit impact but must not be the only replay control | Add cryptographically random nonce + persistent state record; atomically consume once before token exchange; test duplicate callback race |
| OAUTH-02 | Future-issued state is not explicitly rejected | Age check only rejects `age > 10 minutes`; a negative age passes | Clock-skew/future timestamp acceptance weakens expiry semantics | Require `age >= 0 && age <= TTL`; test future timestamp |
| OAUTH-03 | OAuth state carries workspace/account but no initiating user identity | `signOAuthState(workspaceId, accountId)` | Any authenticated workspace member who can start the action may initiate a connection; callback cannot distinguish a different workspace member completing it | Decide whether workspace-level authorization is intended; otherwise bind initiating Firebase UID and enforce owner/admin role at start |
| OAUTH-04 | `accountId` in signed state is not used by `completeOAuth` to constrain which account rows are updated | Callback persists all managed pages to the workspace using workspace/platform/external ID upserts | Starting from one account can connect a broad set of pages and cannot explicitly bind the callback to that selected row/company | Define UX contract: connect all managed pages or only selected page; enforce selected account/company mapping and prevent unintended association |
| OAUTH-05 | Page and Instagram account persistence is a sequence of independent queries | Loop of page upsert then optional Instagram upsert; no encompassing transaction | Partial connection if a later page/Instagram write fails; user may see incomplete set and retry | Wrap DB persistence in transaction; define all-or-nothing vs partial-success contract and report per-account failures |
| OAUTH-06 | OAuth callback redirects to a fixed `APP_URL` origin | `socialWebhooks.ts` builds redirects from server env | Good: no callback-supplied open redirect observed in inspected route | Retain server-controlled redirect base; test hostile query parameters do not alter redirect host |

### OAuth-specific design recommendation

Use a dedicated `social_oauth_states` table (or an existing secure one-time state store if already present) with: hash of random nonce/state identifier, workspace ID, initiating user ID, optional target social-account ID, requested scopes, dropped scopes, created/expiry/consumed timestamps. Store only a hash of the nonce. Callback must atomically transition an unconsumed, unexpired row to consumed before contacting Meta. State signature can remain defense-in-depth, but must not substitute for one-time consumption.

Do not store raw OAuth codes or provider access tokens in logs. Keep token encryption and public projection behavior.

## 3. Publishing lifecycle: verified behavior

- Manual publish loads post by `post.id + workspace_id`, requires status `approved` or `scheduled`, validates required caption/media, then calls the shared publish-and-record path.
- `publishOne` resolves the account using `accountToken(workspaceId, accountId)`; account lookup includes workspace ID and decrypts token only server-side.
- Facebook and Instagram publishing paths call provider APIs and then persist `published` + provider external ID, or `failed` + error.
- User tick selects due scheduled posts in the current workspace.
- Cron path validates `CRON_SECRET`, selects due scheduled posts across workspaces, and uses the same provider publishing path.
- Cron limit is clamped to 1–25; manual tick is clamped to 1–10.
- Posts are loaded with workspace predicates; cron starts from the global due queue and carries the selected row's workspace ID into subsequent lookup/update.

## 4. Publishing findings

| ID | Finding | Evidence | Risk | Required remediation |
|---|---|---|---|---|
| PUB-01 | No atomic claim/lock before external publish | Both manual and cron paths read `approved/scheduled` then call provider; status changes only after remote call | Concurrent cron invocations, UI click + cron, or retry can publish the same post more than once | Add atomic claim transition (e.g. `scheduled/approved → publishing`) with claim token/lease; only claim winner calls provider |
| PUB-02 | No idempotency key persisted before provider side effect | `publishAndRecord` writes final state after network request | Timeout after Meta accepts but before DB update leaves row eligible for a second publish | Persist attempt record before call; use provider idempotency if available; reconcile ambiguous outcomes by provider lookup before retry |
| PUB-03 | Failed status is terminal for current due selector, but recovery semantics are not defined | Due query only selects `status='scheduled'`; failed posts are not retried automatically | Safe against blind retry, but may strand transient failures and needs an explicit operator retry path | Define retryable vs permanent failures, manual retry transition, attempt count/backoff and operator-visible reason |
| PUB-04 | Multi-media publish can leave orphaned provider uploads/containers | Upload/container steps occur before final publish; partial failure returns immediately | Provider-side unpublished media may remain; repeated attempts can duplicate uploads | Record provider container/upload IDs and lifecycle; cleanup or reuse safe pending containers |
| PUB-05 | No DB lock around due selection | Cron uses `SELECT ... ORDER BY ... LIMIT` without `FOR UPDATE SKIP LOCKED` | Multiple cron workers can select identical due rows | Claim rows transactionally with `FOR UPDATE SKIP LOCKED` or conditional update-returning |
| PUB-06 | Cron accepts secret in query string | `socialCron.ts` reads `query.secret`; test explicitly asserts query form accepted | Credential can leak through logs, telemetry and copied URLs | Header-only authentication; update tests and scheduler documentation |
| PUB-07 | Publish eligibility check is shared, but approval actor/role evidence is outside this module | `publishPost` checks status only | If another action can set `approved` without appropriate reviewer authority, publish gate is insufficient | Audit `approvePost` / `schedulePost` for role, workspace, transition and audit trail; enforce server-side approval policy |
| PUB-08 | Scheduled posts with missing media are marked failed by cron | `publishDueAcrossWorkspaces` updates failed status | Avoids infinite retry; confirm product semantics and user notification/recovery | Add tests and an explicit correction/requeue action |

### Recommended publishing state machine

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_approval
  pending_approval --> approved
  pending_approval --> rejected
  approved --> scheduled
  approved --> publishing
  scheduled --> publishing: atomic claim
  publishing --> published: provider confirms
  publishing --> failed: definite provider rejection
  publishing --> unknown: timeout / ambiguous result
  unknown --> reconciling
  reconciling --> published: provider confirms existing post
  reconciling --> retryable: provider confirms absent
  retryable --> scheduled: explicit retry/backoff
  failed --> scheduled: operator retry after correction
```

Do not implement this state machine by changing status strings alone. Define DB constraints, attempt/claim tables, stale lease recovery, audit events and migration rollback before runtime changes.

## 5. Required tests before remediation merge

### OAuth
- Reject missing, malformed, tampered, expired and future-dated state.
- Consume state once; second callback and concurrent duplicate callbacks fail.
- State cannot be consumed by another workspace.
- State is bound to initiating user/role if policy requires it.
- Meta error/scope retry cannot extend the original state lifetime indefinitely.
- Partial provider response or DB failure does not silently report a fully connected set.
- Cross-workspace account/company IDs cannot be associated.
- Token ciphertext never appears in API response, logs or errors.

### Publishing
- Two concurrent cron calls claim one post only once.
- Cron and manual publish racing claim one post only once.
- Provider accepted request followed by network timeout enters an ambiguous/reconciliation state, not blind retry.
- Worker crash after claim is recovered after lease expiry.
- Duplicate cron invocation is safe.
- Cross-workspace post/account relationship is rejected.
- Only approved/scheduled posts can be claimed.
- Approval actor and transition rules are enforced.
- Multi-media partial failure is observable and recoverable.
- Failed/unknown/retryable states have explicit transitions and audit events.

## 6. Phase 0 disposition

**Verified:** OAuth signature/TTL mechanics, workspace scoping on account reads, token encryption/projection, provider exchange sequence, publishing eligibility checks, workspace predicates, and current cron authentication behavior.

**Confirmed high-priority gaps:** OAuth state replay protection and future timestamp acceptance; no atomic publish claim or safe handling of ambiguous provider outcomes; query-string cron secret accepted.

**Existing test coverage inspected:** `socialOauth.test.ts` covers callback redirects, forged state, missing encryption configuration and refused-scope retry, but does not cover expiry, future timestamps, one-time consumption or duplicate callback races. `socialGraph.test.ts` covers provider request shapes, token exchange shape, webhook signature and format preconditions; it does not exercise the DB publishing lifecycle or concurrent claims. `socialCron.test.ts` explicitly asserts that query-string cron credentials are accepted. No dedicated `socialPublish.test.ts` was found in the repository tree.

**Additional approval finding:** `approvePosts` checks that each post belongs to the caller's workspace, is not published and has a non-empty caption, then records `approved_by` as the caller email/UID. No role/permission check appears in this handler. Whether every verified workspace member is intentionally allowed to approve is a product/security policy decision; if not, add an explicit approver permission and tests. The approval update is also not restricted to an expected prior status in its final UPDATE predicate, so concurrent edits/approval transitions deserve conditional state-transition handling.

**Still requires schema/test inspection:** exact social post/account FK and unique constraints, OAuth callback persistence behavior under DB failure, provider idempotency/reconciliation support, and integration coverage of the publishing lifecycle.

**No runtime changes made.** These findings should be accepted as engineering requirements before implementing schema or behavior changes.
