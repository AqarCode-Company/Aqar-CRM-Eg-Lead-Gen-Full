# @aqar/testing

## What it owns

The shared test renderer: a React tree with the locale and workspace providers already around it,
and a default workspace fixture.

## Public exports

`renderWithProviders`, `testWorkspace`, and the `RenderOptions` type.

## How an app consumes it

```ts
import { renderWithProviders, testWorkspace } from '@aqar/testing';

renderWithProviders(<Probe />, { locale: 'en' });
```

An app test that renders a component under `I18nProvider` and `TenantProvider` by hand is the
duplication this package removes.

## What it deliberately does not do

- **Provide a test runner or a mock server.** The runner is the app's own Vitest project; the API
  is stubbed at the contract boundary by the test that needs it.
- **Seed a database.** The central integration suites own that.

## Tests

`index.test.tsx` proves the providers are actually applied, by reading the locale and the workspace
from a probe component.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
