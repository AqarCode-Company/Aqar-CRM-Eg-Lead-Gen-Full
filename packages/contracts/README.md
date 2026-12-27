# @aqar/contracts

## What it owns

The wire contract between the server and every application: the action names the API accepts and
the types that travel with them. The generated part says so in its own header.

## Public exports

`.` re-exports `./db-actions`: `DB_ACTIONS` (the action list) and the `DbAction` union derived from
it. `./website-pricing` holds the website plan and add-on types, the unit wording, the published
tier floors and the VAT block. The API imports that file by relative path, because Vercel builds the
functions from source and a workspace-package import there has not been verified.

## How an app consumes it

`@aqar/api-client` types its requests with `DbAction`, and an app that switches on an action
imports the union from here rather than restating the strings. `pnpm run contracts:generate` writes
`src/db-actions.ts` from the server's action list; the file is generated and never hand-edited.

## What it deliberately does not do

- **Hold a runtime.** It is types, constants and two pure helpers, so any consumer can import it without pulling in a
  client, a framework or a database driver.
- **Describe the response bodies.** Those live with the handler; the contract names the action.

## Tests

`tests/contracts.test.ts` fails when the generated file drifts from the server's action list, and
`apps/commercial-hub/features/websites/publishedPrices.test.ts` when the published prices drift from the
delivery kit.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
