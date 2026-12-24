# @aqar/api-client

## What it owns

The data client every app reads and writes through. It keeps the Firestore-shaped call surface
(`collection`/`doc`/`query`/`where`/`setDoc`/`writeBatch`/`serverTimestamp`) that the CRM's service
layer was written against, and translates each call into a request to the platform API, which
verifies the ID token and scopes the statement to the caller's workspace.

## Public exports

`.` exports the call surface: `configureApiClient`, `collection`, `doc`, `docFromCollection`,
`query`, `where`, `orderBy`, `limit`, `startAfter`, `getDoc`, `getDocs`, `setDoc`, `updateDoc`,
`writeBatch`, `serverTimestamp`, `Timestamp`, `DbHandle`, plus `isDataLayerRejection` /
`markDataLayerRejection` for a refusal that has to travel to the screen unchanged.

## How an app consumes it

The host calls `configureApiClient` once with a `getToken` function; every app does this in its
`providers.tsx`, taking the token from `@aqar/auth`'s session:

```ts
configureApiClient({ getToken: () => user.getIdToken() });
```

Nothing in the package reads `import.meta.env`, `process.env` or a cookie, which is why the same
package serves the Vite app and the Next apps.

## What it deliberately does not do

- **Decide anything.** It is a transport: no permission check, no workspace derivation, no retry
  policy of its own.
- **Store a token.** The token is fetched per request through `getToken`; the package never holds
  one.

## Tests

`callApi.test.ts` and `writeBatch.test.ts` cover the request shape and the batch translation.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
