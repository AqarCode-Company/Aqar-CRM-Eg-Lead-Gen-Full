# @aqar/i18n

## What it owns

Locale state and the two dictionaries: `ar` (the default, RTL) and `en` (LTR). One provider sets
`lang` and `dir` on the document and remembers the choice in a cookie and local storage.

## Public exports

`.` exports `I18nProvider`, `useI18n`, `useOptionalI18n` and the `Locale` type. `./ar.json` and
`./en.json` are the dictionaries themselves, for a caller that needs the raw strings.

## How an app consumes it

The app wraps its tree once and reads strings with `t`:

```ts
const { locale, dir, t, setLocale } = useI18n();
```

Keys are the contract: a key that exists in `ar.json` and not in `en.json` is a gap, and the screen
says the Arabic rather than a key name.

## What it deliberately does not do

- **Format dates and numbers.** `@aqar/ui/formatting` owns that, with the Latin-digit rule.
- **Decide direction per screen.** Direction follows the locale, once.

## Tests

`index.test.tsx` covers server rendering, hydration, the cookie and the document attributes.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
