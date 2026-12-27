# @aqar/auth

## What it owns

The Firebase Authentication runtime: the app, the Google provider, the emulator policy, and the
session provider every app renders. Firebase Auth is the only Firebase product the platform uses.

## Public exports

`.` exports `buildAuthRuntime`, `resolveAuthEmulatorUrl`, `AuthProvider`, `useAuth` and the
`AuthRuntime` / `AuthContextValue` types. `./login-screen` exports `LoginScreen`.

## How an app consumes it

The host reads its own environment and passes the configuration in, because Next.js
inlines `process.env.NEXT_PUBLIC_*` only where the application names it:

```ts
const runtime = buildAuthRuntime({ config, mode, envNames: { apiKey: 'NEXT_PUBLIC_FIREBASE_API_KEY' } });
<AuthProvider auth={runtime.auth} googleProvider={runtime.googleProvider} configured={runtime.isConfigured}>
```

The emulator is allowed only when the variable is set, the build is not a production build, and the
host is loopback.

## What it deliberately does not do

- **Verify a token.** The server verifies every request; a decoded payload in the browser is a
  claim by the caller, never an identity.
- **Hold a workspace.** `@aqar/tenant-context` carries that for the UI, and the server derives the
  real one.

## Tests

`LoginScreen.test.tsx` covers the screen's states and its error wording.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
