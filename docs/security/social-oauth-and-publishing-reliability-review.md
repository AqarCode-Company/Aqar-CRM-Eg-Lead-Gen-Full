# Social OAuth and Publishing Reliability Review

**Original audit baseline:** `main` @ `23d1d6a63ebe9d2968aeb875df3b84b81b19f357`  
**Status reconciliation:** reviewed against the current `main` implementation on 2026-12-19; resolved findings are labeled below.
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
- `readOAuthState` checks the HMAC, rejects expired and future-issued state; `completeOAuth` atomically consumes a registered workspace/account-bound state before contacting Meta. See `api/_lib/socialAccounts.ts` and migration `0026_social_oauth_states.sql`.
- `completeOAuth` checks encryption configuration before exchanging the code, exchanges short-lived then long-lived user token, lists managed pages and seals page tokens before persistence.
- Account upsert keys include workspace, platform and external provider ID. Public account projection omits token ciphertext.
- Scope refusal can retry after dropping only scopes named by Meta and recognized in the app's required-scope list.

## 2. OAuth findings

| ID | Finding | Evidence | Risk | Required remediation |
|---|---|---|---|---|
| OAUTH-01 | **Resolved on `main`:** callback state is single-use | `registerOAuthState` stores only a SHA-256 hash; `consumeOAuthState` atomically requires an unconsumed, unexpired row scoped to workspace/account | Replayed or concurrent callbacks are rejected before provider exchange | Retain the state ledger and replay/concurrency regression coverage in `api/_lib/socialOauth.test.ts` |
| OAUTH-02 | **Resolved on `main`:** future-issued state is rejected | `readOAuthState` rejects negative age as well as state older than the 10-minute TTL | Future timestamps no longer bypass the expiry window | Retain the future-state regression test in `api/_lib/socialOauth.test.ts` |
| OAUTH-03 | OAuth state carries workspace/account but no initiating user identity | `signOAuthState(workspaceId, accountId)` | Any authenticated workspace member who can start the action may initiate a connection; callback cannot distinguish a different workspace member completing it | Decide whether workspace-level authorization is intended; otherwise bind initiating Firebase UID and enforce owner/admin role at start |
| OAUTH-04 | `accountId` in signed state is not used by `completeOAuth` to constrain which account rows are updated | Callback persists all managed pages to the workspace using workspace/platform/external ID upserts | Starting from one account can connect a broad set of pages and cannot explicitly bind the callback to that selected row/company | Define UX contract: connect all managed pages or only selected page; enforce selected account/company mapping and prevent unintended association |
| OAUTH-05 | Page and Instagram account persistence is a sequence of independent queries | Loop of page upsert then optional Instagram upsert; no encompassing transaction | Partial connection if a later page/Instagram write fails; user may see incomplete set and retry | Wrap DB persistence in transaction; define all-or-nothing vs partial-success contract and report per-account failures |
| OAUTH-06 | OAuth callback redirects to a fixed `APP_URL` origin | `socialWebhooks.ts` builds redirects from server env | Good: no callback-supplied open redirect observed in inspected route | Retain server-controlled redirect base; test hostile query parameters do not alter redirect host |

### OAuth-specific design recommendation

Implemented baseline: `social_oauth_states` stores only a SHA-256 state hash with workspace/account/scopes and expiry/consumed timestamps; callback atomically consumes it before provider exchange. Remaining policy questions are whether to bind the initiating Firebase user and whether a selected account should constrain which managed pages are persisted. Keep those decisions separate from the resolved replay and timestamp findings.

Do not store raw OAuth codes or provider access tokens in logs. Keep token encryption and public projection behavior.

## 3. Publishing lifecycle: verified behavior

- Manual publish loads post by `post.id + workspace_id`, requires status `approved` or `scheduled`, validates required caption/media, then conditionally claims the row as `publishing` using the loaded PostgreSQL `xmin` row version before calling the provider. Post edits use the same row-version check; approval is limited to `draft/in_review`; rejection is limited to pre-publish states. These transitions cannot overwrite a `publishing` claim.
- `publishOne` resolves the account using `accountToken(workspaceId, accountId)`; account lookup includes workspace ID and decrypts token only server-side.
- Facebook and Instagram publishing paths call provider APIs and then persist `published` + provider external ID, or `failed` + error.
- User tick selects due scheduled posts in the current workspace.
- Cron path validates `CRON_SECRET`, selects due scheduled posts across workspaces, reloads each post under its workspace, rechecks `status = 'scheduled'` and `scheduled_at <= now()`, validates media, then conditionally claims the unchanged row as `publishing` using `xmin` before calling the provider.
- Cron limit is clamped to 1–25; manual tick is clamped to 1–10.
- Posts are loaded with workspace predicates; cron starts from the global due queue and carries the selected row's workspace ID into subsequent lookup/update. Provider success/failure is recorded only while the row remains in the `publishing` state.

## 4. Publishing findings

| ID | Finding | Evidence | Risk | Required remediation |
|---|---|---|---|---|
| PUB-01 | Atomic publishing claim and state-transition protection are implemented; durable lease/recovery is not | Manual and cron paths use a conditional `UPDATE` that checks workspace, expected status, and `xmin` row version before setting `publishing`; edit/approve/reject transitions are also conditional and cannot overwrite that claim | Concurrent workers cannot both win the same row version or cancel/edit a claimed post, but a process crash can leave a row stuck in `publishing` because there is no lease/attempt record | Add durable attempt/claim metadata, lease expiry, stale-claim recovery, and reconciliation before automated recovery |
| PUB-02 | No durable provider idempotency key or attempt record | `publishAndRecord` records provider outcome after the external call; the claim prevents immediate concurrent retries but does not persist a provider idempotency key | A crash or timeout after Meta accepts but before local success is recorded can leave an ambiguous `publishing` row; blindly resetting it could duplicate the post | Persist attempt/provider correlation metadata before the call; reconcile ambiguous outcomes by provider lookup before any retry |
| PUB-03 | Failed status is terminal for current due selector, but recovery semantics are not defined | Due query only selects `status='scheduled'`; failed posts are not retried automatically | Safe against blind retry, but may strand transient failures and needs an explicit operator retry path | Define retryable vs permanent failures, manual retry transition, attempt count/backoff and operator-visible reason |
| PUB-04 | Multi-media publish can leave orphaned provider uploads/containers | Upload/container steps occur before final publish; partial failure returns immediately | Provider-side unpublished media may remain; repeated attempts can duplicate uploads | Record provider container/upload IDs and lifecycle; cleanup or reuse safe pending containers |
| PUB-05 | Due-list selection is not locked with `SKIP LOCKED`; the later conditional claim is the concurrency boundary | Cron selects IDs globally, then reloads and claims each row with workspace/status/row-version predicates | Multiple workers may read the same due ID and waste a slot, but only one can transition the current row version to `publishing` | Consider `FOR UPDATE SKIP LOCKED` or an atomic queue-claim query if worker contention becomes material; retain the conditional claim regardless |
| PUB-06 | **Resolved on `main`:** cron secret is accepted only in Authorization Bearer | `handleSocialCron` reads the authorization header; `socialCron.test.ts` rejects a valid query-string secret | URL logs and copied links no longer carry the cron credential | Keep the header-only contract and ensure external schedulers use it (commit `1f5ea608a6f29c212a8f5a2d0960f1448edcb2cd`) |
| PUB-07 | Cron eligibility is rechecked after reload; approval actor/role evidence remains outside this module | Cron verifies current `scheduled` status and due timestamp, and both manual and cron paths require a successful conditional claim. `approvePosts` still needs a separate role/permission and transition audit | A caller may be able to create an approved state without the intended reviewer authority if the approval handler lacks a role check | Audit `approvePosts` / `schedulePost` for role, workspace, expected prior status, and audit trail; enforce the approved policy server-side |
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
- Edit, approval, rejection, and reschedule racing a publish claim cannot mutate the claimed row or cause a provider/local-state mismatch.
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

**Resolved on `main`:** OAuth state replay and future timestamp acceptance are closed by the one-time workspace/account-bound state ledger and regression cases. Query-string cron credentials are rejected; the endpoint accepts Authorization Bearer only. **Remaining high-priority gaps:** ambiguous provider outcomes still need durable attempt/idempotency and reconciliation; publishing claims still lack lease recovery and durable attempts; approval role policy and OAuth account-selection/initiator policy remain unresolved decisions.

**Existing test coverage inspected:** `socialOauth.test.ts` covers callback redirects, forged state, missing encryption configuration, refused-scope retry, single-use state storage/consumption and future timestamp rejection. The state-store test verifies the hash is persisted instead of the raw state and that a consumed state cannot be consumed again. `socialGraph.test.ts` covers provider request shapes, token exchange shape, webhook signature and format preconditions. `socialPublish.test.ts` covers rejected/rescheduled posts between due selection and reload, conditional claim loss and manual publish races. `socialPostTransitions.test.ts` covers edit/approve/reject attempts while publishing and stale row-version transitions. `socialCron.test.ts` rejects query-string credentials and accepts the Authorization header contract.

**Additional approval finding — baseline policy question:** The baseline handler checked workspace ownership and caption presence, then recorded `approved_by` as the caller email/UID. This PR now limits approval to `draft` or `in_review` and uses both the expected prior status and PostgreSQL `xmin` row-version predicate, closing the concurrent-transition gap. No role/permission check appears in this handler. Whether every verified workspace member is intentionally allowed to approve remains a product/security policy decision; if not, add an explicit approver permission and tests.

**Still requires schema/test inspection:** exact social post/account FK and unique constraints, OAuth callback persistence behavior under DB failure, provider idempotency/reconciliation support, and integration coverage of the publishing lifecycle.

**Runtime-change boundary:** This is an audit artifact; no live provider calls or production mutations were performed. The conditional publish claim, row-version transition guards, one-time OAuth state consumption and header-only cron authentication are already on `main`. Remaining implementation work is limited to the unresolved items above and requires its own scoped change.
