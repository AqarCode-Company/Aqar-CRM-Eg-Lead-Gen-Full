# @aqar/tenant-context

## What it owns

The workspace the interface is showing, for display and for formatting decisions. It carries UI
context only.

## Public exports

`TenantProvider`, `useTenant`, `useOptionalTenant` and the `Workspace` type (id, owner, locale,
timezone, page size).

## How an app consumes it

The app provides the workspace it read from the API:

```ts
<TenantProvider workspace={workspace}>...</TenantProvider>
```

and a screen reads the timezone or the locale from it instead of hard-coding one.

## What it deliberately does not do

- **Derive, establish or vouch for identity.** The workspace here is a value the server already
  decided; this package is not an authorization boundary and must never become one.
- **Read from the API.** The app fetches, the provider carries.

## Tests

`index.test.tsx` covers the provider, the strict hook and the optional one.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
