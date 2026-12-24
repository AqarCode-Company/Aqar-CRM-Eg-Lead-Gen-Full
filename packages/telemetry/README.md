# @aqar/telemetry

## What it owns

One way to record an event: a validated name, a level, a timestamp and redacted data, written to a
sink the host supplies.

## Public exports

`createTelemetry`, `consoleSink`, `EVENT_NAME`, `redact`, `isSensitiveKey`, `isSensitiveValue`,
`SENSITIVE_KEY_WORDS`, `DEFAULT_REDACTED_KEYS`, and the `TelemetryEvent`, `TelemetrySink`,
`TelemetryOptions`, `TelemetryLevel` types.

## How an app consumes it

The host builds one instance and passes it down; nothing is recorded implicitly:

```ts
const telemetry = createTelemetry(sink, { app: 'crm-sales' });
telemetry.event('crm.company_saved', { id });
```

**No app imports this yet.** It exists, it is tested, and it is not wired into a screen: saying it is
in use would be a claim the tree does not support.

## What it deliberately does not do

- **Choose a sink or a vendor.** The sink is the host's, so the package has no network code and no
  provider dependency.
- **Record anything by itself.** No automatic page views, no automatic errors.

## Tests

`index.test.ts` covers name validation, redaction of sensitive keys and values, and the fixed-clock
event shape.

## Version

`0.0.0` and `private`, like every package in this workspace: they are internal, consumed through
`workspace:*`, and versioned with the repository rather than released. The policy and the guard that
holds every package to it are in [docs/engineering/versioning.md](../../docs/engineering/versioning.md).
