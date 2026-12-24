# @aqar/typescript-config

## What it owns

The TypeScript configurations the apps and libraries extend: `base.json` (strict, ES2022,
bundler resolution, `noUncheckedIndexedAccess`), `nextjs.json` for an app, `library.json` for a
package that ships JSX.

## Public exports

`./base.json`, `./nextjs.json`, `./library.json`.

## How an app consumes it

An app's `tsconfig.json` extends it:

```json
{ "extends": "@aqar/typescript-config/nextjs.json" }
```

A package adds `"@aqar/typescript-config": "workspace:*"` to its devDependencies and extends
`library.json`.

## What it deliberately does not do

- **Export code.** Configuration only, never runtime.
- **Hold app-specific paths.** An app's `paths` stay in that app's tsconfig.

## Tests

No unit test: it is JSON, and `pnpm typecheck` in each app is what proves it.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
