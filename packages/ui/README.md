# @aqar/ui

## What it owns

The shared UI kit: the app shell, page headers, forms, tab navigation, toasts, tooltips, the focus
trap, formatting helpers and the motion tokens. Every app renders these instead of its own copies.

## Public exports

`.` and the subpaths in `package.json`: `./primitives`, `./layout`, `./form`, `./controls`,
`./choice`, `./data-workspace`, `./tab-nav`, `./toast`, `./page-header`, `./page-header-actions`,
`./page-header-badge`, `./file-picker`, `./formatting`, `./month-field`, `./time-field`, `./shell`,
the `./legal/*` screens, and the stylesheets `./styles/base.css`, `./styles/primitives.css`,
`./styles/app-base.css`.

## How an app consumes it

```ts
import { LoadingState, ErrorState } from '@aqar/ui/primitives';
import { formatDateTime } from '@aqar/ui/formatting';
```

Class strings stay in this package and are built from `@aqar/design-tokens`; the style-layer guard
scans it so the design system cannot drift.

## What it deliberately does not do

- **Read application data or know a route.** Components are presentational: content, state and
  actions come from the owning feature.
- **Hide a control and call it authorization.** Hiding is presentation; the API refuses.

## Tests

`src/*.test.ts(x)` cover the pure helpers (`formatting`, `focusRestore`, `motion`) and the focus
trap's keyboard behaviour. Primitive rendering is covered by the app tests that render them.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
