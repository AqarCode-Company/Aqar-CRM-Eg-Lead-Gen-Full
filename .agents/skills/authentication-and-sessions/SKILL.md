---
name: authentication-and-sessions
description: Change how a caller becomes a verified principal in Aqar CRM - the Firebase session, the server verifier, the workspace bootstrap, the bearer API token, the signed-out gate and the auth emulator - without creating a second place that decides identity.
---
# Authentication and Sessions

## Purpose and scope

Owns identity: how a request proves who is calling, where that proof is verified, how a verified principal becomes a workspace, how the browser holds and refreshes a session, how a signed-out visitor is handled, and what a bearer API token may do. It does not own authorization or record scoping once the principal is known (`tenant-boundaries`), the trust model the verifier sits in (`security-review`), the token vocabulary as an API surface (`backend-api`), or which route renders the sign-in screen (`nextjs-app-router`).

The line between this skill and `tenant-boundaries` is the whole point of both: this skill answers "who is calling", and that one answers "what may this caller touch". A change that blurs them has created the second decision point this repository forbids.

## When to activate

- Any change to `authenticateRequest`, `verifyIdToken` or `ensureWorkspaceFor` in `api/_lib/db.ts`.
- A new endpoint, route handler or server action that must know the caller.
- Changing `packages/auth`: the session provider, the sign-in screen, the emulator policy, the runtime configuration.
- Anything that touches the bearer API token path in `api/_lib/tokenAuth.ts` or the `crm.api_tokens` table.
- A signed-out or session-expired behaviour, a redirect after sign-in, a gate that shows the wrong thing while the session loads.
- A new environment variable that carries a Firebase value.

## Current state, dated

Re-read the files; this is a snapshot at `main` `afb3e37` on 2026-12-24.

- **Firebase Auth is the only Firebase product the platform uses.** The client session lives in `packages/auth`, which takes its configuration from the host: `apps/crm-sales/app/providers.tsx` reads `NEXT_PUBLIC_FIREBASE_*` and `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`, and the same variables are listed in `.env.example`.
- **The server verifies on every request.** `verifyIdToken` in `api/_lib/db.ts` calls Identity Toolkit `accounts:lookup` with the server-side `FIREBASE_API_KEY`, so the signature and expiry are checked by the provider and the `uid` comes from the lookup, never from the token payload. The payload is read only to cap how long the result is cached.
- **The verifier caches, deliberately and narrowly.** Up to 500 tokens are cached with an expiry taken from the token itself, and concurrent verifications of the same token share one in-flight call. A cache is not a session: a revoked user is still refused by the provider lookup once the entry expires.
- **The responses are fixed.** No `Authorization` header is 401 "Authentication required."; a verifier that cannot reach the provider is 503; a failed lookup is 401 "Invalid or expired session."; an unverified email is 403 "Verify your email address to continue." `authenticateRequest` takes a `requireVerifiedEmail` option for source compatibility and ignores it, so no caller can weaken the email requirement.
- **`ensureWorkspaceFor` creates the workspace a first-time principal needs.** It is called on the authenticated path in `api/_lib/db.ts`, not from a client.
- **`api/_lib/apiHandlers.ts` is the only file that calls `authenticateRequest`**, at its two entry points on the generic action path.
- **A bearer API token is a second identity path.** `api/_lib/tokenAuth.ts` accepts an `aqc_`-prefixed token, resolves it by SHA-256 hash on every request with no cache, and maps it to one workspace plus a fixed scope set from `TOKEN_SCOPES`. `TOKEN_ACTIONS` is the action allow-list; minting tokens, provider keys, settings and applying proposals are outside it whatever scopes the token holds. Rows live in `crm.api_tokens`.
- **The client is presentation.** `@aqar/tenant-context` carries the workspace for the UI and is not an authorization boundary; `@aqar/api-client` takes a `getToken` function from the host through `configureApiClient`, so the token is fetched per request rather than stored in the package.
- **A signed-out visitor sees the sign-in screen, not an empty page.** Every data route renders a `*Gate.tsx` client component that shows `LoadingState` until `authReady`, `LoginScreen` from `@aqar/auth/login-screen` when there is no user, and the feature view otherwise. `apps/crm-sales/app/(app)/prospects/ProspectsGate.tsx` is the shape to copy.
- **The emulator policy is one function.** `resolveAuthEmulatorUrl` in `packages/auth` allows the emulator only when the variable is set, the build is not a production build, and the host is loopback.
- **The tests that already prove it:** `api/_lib/apiHandlers.test.ts`, `api/_lib/dbIdentity.test.ts` (a read is scoped to the verified principal and a forged workspace field is rejected before any row is written), `api/_lib/authEmulator.test.ts`, `api/_lib/tokenAuth.test.ts`, `api/_lib/tokenAuth.integration.test.ts`, and `packages/auth/src/LoginScreen.test.tsx`.

## Required investigation

1. Which identity path does this request take: a Firebase ID token or an `aqc_` bearer token? Name the branch that handles it before changing anything.
2. Where is identity decided today? It is `authenticateRequest` for the session path. If your change adds a second place that reads a token, stop.
3. Is the caller's email verified, and does this path require it? The verifier refuses unverified email on every database and API path; a path that does not is a finding.
4. What does the client hold, and where does it come from? Trace `getToken` in the host to `configureApiClient` and confirm the token is fetched, not stored in a package.
5. What happens while the session is loading, when it fails, and when it expires mid-action? Read the gate and the error branch, not only the happy path.
6. Which test would fail if identity were taken from the request body? If none exists, that is the test to add.

## Engineering principles

- **One verifier.** Identity is decided in `api/_lib/db.ts` and nowhere else. A second verifier, a local token decode, or a helper that reads a `workspaceId` claim is a defect even when it agrees.
- **The provider's answer is the identity.** The lookup's `localId` is the uid. A decoded payload is a claim by the caller.
- **Verified email is mandatory.** Every database and API identity requires it, and the option that used to relax it no longer can.
- **The client never decides the workspace.** The UI may display it; the server derives it from the verified principal.
- **A token is fetched per request and never stored in a URL.** No query string, no fragment, no log line.
- **A bearer token is narrower than a session, always.** It carries scopes, it is hashed at rest, revocation is immediate because there is no cache, and it can never apply a proposal.
- **A gate is a UI contract, not a security control.** It decides what a signed-out visitor sees; it never decides what they may read.
- **Fail closed with a distinguishable status.** 503 for an unavailable verifier, 401 for a bad credential, 403 for a verified-email refusal: three different outcomes, because a client acts differently on each.

## Implementation guidelines

### The request path, in order

| Step | Where | What must be true |
|---|---|---|
| 1. Read the header | `api/_lib/db.ts` | `Authorization: Bearer <token>`, exactly one scheme, case-insensitive |
| 2. Verify | `verifyIdToken` | Identity Toolkit lookup; the uid comes from the response, not the payload |
| 3. Distinguish failure | `authenticateRequest` | 503 when the verifier is unreachable, 401 when the credential is refused |
| 4. Require verified email | `authenticateRequest` | 403, and no caller can turn this off |
| 5. Bootstrap the workspace | `ensureWorkspaceFor` | A first-time principal gets a workspace; the workspace is derived, never supplied |
| 6. Authorize the record | the handler's predicates | `tenant-boundaries` owns this half |

### Adding an authenticated endpoint

1. Route it through the existing generic action path or the shared handler in `api/_lib`; do not write a new verifier beside it.
2. Call `authenticateRequest` and return its `DbApiResult` unchanged when it is a failure, so the status the client sees is the one this table defines.
3. Derive the workspace from the returned principal. Never read a workspace id from the body, a header or a query parameter.
4. Add a case to `api/_lib/apiHandlers.test.ts` or `api/_lib/dbIdentity.test.ts` proving a forged workspace field is rejected before any row is written.
5. If the endpoint is also reachable by a bearer token, add the action to `TOKEN_ACTIONS` with the narrowest scope that works, and say in the PR why that scope is enough.

### The signed-out gate

```tsx
'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';

export function ExampleGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <ExampleView />;
}
```

The three branches are the contract: nothing data-backed before the session is ready, the sign-in screen instead of a business route when signed out, the view when signed in. A fourth branch that renders an empty page is a bug the user experiences as a hang.

### The client runtime

The host builds the runtime once, in `apps/crm-sales/app/providers.tsx`, with `createAuthRuntime({ config, emulatorHost, mode, envNames })`, and passes `getToken` to `configureApiClient`. A new app does the same in its own `providers.tsx` rather than reading `process.env` inside `packages/auth`: the package reads no environment on purpose, so there is one implementation and the error messages can name the variable the host actually has.

### API tokens

- Issue through the existing token action, store only the hash, and show the plaintext once at creation.
- Scopes come from `TOKEN_SCOPES`; a new scope is a decision, not a string.
- Add the action to `TOKEN_ACTIONS` only when a token legitimately needs it. Anything that mints credentials, reads provider keys, changes settings or applies a proposal stays out.
- Revocation is the delete; because the lookup is uncached, the next request fails. Say so when someone asks for an expiry feature.

### The emulator, and the rig

The emulator exists for the disposable local rig (`docs/development/dev-rig.md`). `resolveAuthEmulatorUrl` refuses it in a production build and from any non-loopback host, and `api/_lib/authEmulator.ts` is what the tests use. Never widen that policy to make a deployment work; a build that needs the emulator to sign in is misconfigured.

## Anti-patterns

- A second `verifyIdToken`, a local JWT decode, or `JSON.parse(atob(token.split('.')[1]))` anywhere in `apps/` or `packages/`.
- Trusting `workspaceId`, `ownerId` or `uid` from a request body, a header or a query parameter.
- Reading the session inside `packages/auth` from `process.env`, which makes one package behave differently per host.
- Storing an ID token in `localStorage` for convenience, or putting one in a URL.
- A route that renders nothing while `authReady` is false.
- A "temporary" bypass for the harness that survives into a production build.
- Widening `TOKEN_ACTIONS` to make one integration convenient.
- Treating a signed-out gate as the thing that protects the data.
- Catching the 403 for an unverified email and continuing.
- Logging a token, an email address or a uid in a metric label.

## Security considerations

- The three failure statuses are a contract: 401 and 403 must not be collapsed, or a client retries a credential that will never work.
- The verifier is on the critical path of every request. Its 503 branch is deliberate: an unavailable identity provider must not become an open door.
- The token cache is bounded (500 entries) and cleared when it fills. Do not raise that bound without saying what it protects against.
- A bearer token is a long-lived credential in someone else's system. It is hashed at rest, scoped, and revocable; anything more permissive belongs in a decision record.
- `firebase/firestore.rules` is a second authorization surface with its own rules; a change to who may read what that leaves it untouched is incomplete (`security-review`).
- A cookie scoped to a parent domain is shared by everything on it. The repository has one origin, so the default is the safe one; do not widen it for a handoff.
- Preview deployments get their own credentials and their own auth callbacks, never production ones.

## Testing and validation

| What changed | Runs |
|---|---|
| The verifier, its statuses, or a handler that calls it | `pnpm test` (`api/_lib/apiHandlers.test.ts`, `api/_lib/dbIdentity.test.ts`) |
| The token path | `pnpm test` (`api/_lib/tokenAuth.test.ts`); `DATABASE_URL="..." pnpm test:postgres` and `DATABASE_URL="..." pnpm test` for `api/_lib/tokenAuth.integration.test.ts` |
| The emulator policy or the sign-in screen | `pnpm test` (`api/_lib/authEmulator.test.ts`, `packages/auth/src/LoginScreen.test.tsx`) |
| A gate or a session-dependent route | `pnpm --filter @aqar/<app> test` |
| Anything server-side | `pnpm typecheck:server` as well as `pnpm typecheck` |

A negative case is the evidence: a request with no header, a request with a forged workspace field, a request with an unverified email. Report which ran on the exact commit and which did not.

## Definition of done

- Identity is still decided in exactly one place, and the change did not add a second reader of a token.
- The workspace comes from the verified principal, and a test proves a forged field is refused.
- The three failure statuses are unchanged, or the change states why one moved.
- The client fetches its token per request; nothing is stored in a URL, a log or a package.
- A signed-out route renders the gate, with all three branches.
- The named tests ran on the exact commit; what did not run is stated.

## Related skills

`tenant-boundaries` for what a verified caller may touch, `security-review` for the trust model and the severity gate, `backend-api` for the handler contract and the action allow-list, `nextjs-app-router` for where the gate and the sign-in route live, `database-schema-design` for `crm.api_tokens` and any identity column, `testing-quality` for the command list.
