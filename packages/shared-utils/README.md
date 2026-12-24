# @aqar/shared-utils

## What it owns

Helpers every app needs and none should re-implement: class-name joining, URL handling, Arabic and
digit normalisation, search matching, phone formatting, request sequencing, select filtering and the
`AppError` family the screens word.

## Public exports

`cn`, `bareDomain`, `decodeUrlText`, `hasPercentEncoding`, `usableUrl`, `buildSearchText`,
`buildSearchTokens`, `matchesNormalizedQuery`, `normalizeArabicText`, `normalizeDigits`,
`AppError`, `ConflictAppError`, `NotFoundAppError`, `ValidationAppError`, `formatAppError`,
`AppErrorCode`, `createAbortableRequestController`, `createRequestSequenceGuard`,
`capabilityLabel`, `competitorLabel`, `humanizeKey`, `filterSelectOptions`, `selectOptionMatches`.

`src/phone.ts` holds the phone helpers (`normalizePhoneNumber`, `buildWhatsAppUrl`, `buildTelUrl`,
`extractPhoneCandidates`) and is imported by path, not through the barrel.

## How an app consumes it

Plain imports, no provider and no configuration:

```ts
import { formatAppError } from '@aqar/shared-utils';
```

`formatAppError` is what turns a refusal code into a sentence in the reader's language, which is why
the codes in `@aqar/permissions` matter to a screen.

## What it deliberately does not do

- **Import React, a framework or the environment.** It is the lowest layer in the graph.
- **Know a domain entity.** Anything that names a company, a project or a proposal belongs to the
  app that owns it.

## Tests

The URL, normalisation and error cases live beside the modules.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
