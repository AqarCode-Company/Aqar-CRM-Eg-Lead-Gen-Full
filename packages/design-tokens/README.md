# @aqar/design-tokens

## What it owns

The one stylesheet allowed to hold a literal design value: colour, spacing, radius, type, control
heights, table rhythm and motion, as CSS custom properties in both scripts.

## Public exports

`./tokens.css` only. There is no JavaScript export on purpose: a token is a CSS variable, and a
component that needs one writes `var(--space-4)`.

## How an app consumes it

An app imports the stylesheet once, at the top of its global stylesheet or layout:

```css
@import '@aqar/design-tokens/tokens.css';
```

`scripts/check-style-layer.mjs` fails the build on a literal value in any other file, so the tokens
are the only way a colour or a spacing reaches a screen.

## What it deliberately does not do

- **Ship components.** `@aqar/ui` owns the primitives; this package owns the values they read.
- **Export JavaScript constants for the tokens.** A second source for the same value is how the two
  drift.

## Tests

No unit test: the file is data, and the guard that matters is the style-layer check, which fails on
a literal anywhere else.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
