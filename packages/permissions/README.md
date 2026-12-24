# @aqar/permissions

## What it owns

The permission vocabulary shared by the central API and the screens: the four answers the identity
boundary gives, the workspace rules the write executor enforces, and the UI contract for what a data
route shows while the session is being decided.

## Public exports

| Export | What it is |
|---|---|
| `AUTH_FAILURE`, `authenticationFailure`, `unverifiedEmailRefusal` | The four statuses the identity boundary returns (401, 401, 403, 503) with their messages, so a client can act differently on each |
| `demoWorkspaceWriteRefusal` | A demo workspace is read-only, except for its own workspace row |
| `demoFlagWriteRefusal` | `is_demo` is server-controlled; the current value may be echoed, not changed |
| `ownershipWriteRefusal` | `workspace_id` / `owner_id` must equal the verified principal or the write is refused |
| `selfScopedRecordRefusal`, `selfScopedDeleteRefusal` | `users` and `workspaces` are self-only and have no generic delete |
| `FOREIGN_WORKSPACE_CONFLICT` | An id that already belongs to another workspace is a conflict, not an upsert |
| `resolveSessionGate` (`@aqar/permissions/session-gate`) | `loading` / `unconfigured` / `signed-out` / `ready`, in that order |

## How an app consumes it

Every app's data route gate imports the subpath and renders its own states:

```ts
import { resolveSessionGate } from '@aqar/permissions/session-gate';

const gate = resolveSessionGate({ authReady, user });
if (gate.state === 'loading') return <LoadingState rows={6} />;
if (gate.state === 'signed-out') return <LoginScreen />;
```

An app that has a configuration state to report passes `authConfigured` and gets `unconfigured`
back for it. The signed-in principal comes back on the ready branch, so a route needs no second null
check.

The server side does not import this package at runtime: `api/_lib` is deployed through Vercel's
Node builder, and a workspace-package import there is a build change nobody has verified. Instead
`api/_lib/permissionsContract.test.ts` drives the real executor and compares its refusals with these
rules, so the two cannot drift apart silently.

## What it deliberately does not do

- **Verify identity.** The Firebase lookup in `api/_lib/db.ts` is the only place a token becomes a
  principal. Nothing here decides who is calling.
- **Authorize a read.** A screen that hides a control hides nothing; the API scopes every query.
- **Hold a rule the API does not enforce.** If a rule is added here, the contract test has to prove
  the executor returns it, or the package is describing a policy that does not exist.

## Tests

`pnpm test packages/permissions` runs the rule cases, including the exemptions (a demo workspace's
own row, an ownership field echoed back) and the negative inputs (`null`, a foreign id, a
collection that merely sounds like the exempt one). `api/_lib/permissionsContract.test.ts` holds the
API to the same values.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
