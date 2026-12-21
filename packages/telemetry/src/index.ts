/**
 * Client telemetry contract.
 *
 * The package decides what may leave the application: a validated event name, a level, a
 * timestamp and redacted data. It has no network sink of its own - the host supplies one - so a
 * build cannot start shipping data by importing it. Telemetry must never break the product: an
 * invalid event or a failing sink is swallowed, never thrown.
 */

export type TelemetryLevel = 'debug' | 'info' | 'warn' | 'error';

export interface TelemetryEvent {
  name: string;
  level: TelemetryLevel;
  at: string;
  scope?: string;
  data: Record<string, unknown>;
}

export interface TelemetrySink {
  record(event: TelemetryEvent): void;
}

/** Keys whose values never leave the application, matched case-insensitively at any depth. */
export const DEFAULT_REDACTED_KEYS = [
  'authorization',
  'cookie',
  'password',
  'secret',
  'token',
  'apikey',
  'email',
  'phone',
] as const;

/** Dotted lowercase names, e.g. `auth.sign_in_failed`. At least one dot keeps names grouped. */
export const EVENT_NAME = /^[a-z][a-z0-9]*(\.[a-z0-9_-]+){1,4}$/;

export interface TelemetryOptions {
  /** The application this event came from, recorded on every event. */
  app?: string;
  now?: () => Date;
  redactedKeys?: readonly string[];
  /** How deep redaction walks; deeper values are replaced by a marker instead of being sent. */
  maxDepth?: number;
}

export interface Telemetry {
  event(name: string, data?: Record<string, unknown>): void;
  warn(name: string, data?: Record<string, unknown>): void;
  error(name: string, error: unknown, data?: Record<string, unknown>): void;
  child(scope: string): Telemetry;
}

const OMITTED = '[omitted]';
const DEPTH_LIMIT = '[depth limit]';

/** Deep copy with sensitive keys and non-serializable values removed. */
export function redact(value: unknown, redactedKeys: readonly string[] = DEFAULT_REDACTED_KEYS, maxDepth = 5): unknown {
  const blocked = new Set(redactedKeys.map((key) => key.toLowerCase()));
  const seen = new WeakSet<object>();

  const walk = (item: unknown, depth: number): unknown => {
    if (item === null || item === undefined) return item;
    if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint') return String(item);
    if (typeof item !== 'object') return item;
    if (depth >= maxDepth) return DEPTH_LIMIT;
    if (seen.has(item as object)) return '[circular]';
    seen.add(item as object);
    if (Array.isArray(item)) return item.map((entry) => walk(entry, depth + 1));
    if (item instanceof Date) return item.toISOString();
    if (item instanceof Error) return { name: item.name, code: (item as { code?: unknown }).code ?? undefined };
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(item as Record<string, unknown>)) {
      output[key] = blocked.has(key.toLowerCase()) ? OMITTED : walk(entry, depth + 1);
    }
    return output;
  };

  return walk(value, 0);
}

export function createTelemetry(sink: TelemetrySink, options: TelemetryOptions = {}, scope?: string): Telemetry {
  const now = options.now ?? (() => new Date());
  const redactedKeys = options.redactedKeys ?? DEFAULT_REDACTED_KEYS;

  const record = (name: string, level: TelemetryLevel, data: Record<string, unknown> | undefined) => {
    // A bad name is a developer mistake, but telemetry must never take the app down: drop it.
    if (!EVENT_NAME.test(name)) return;
    const event: TelemetryEvent = {
      name,
      level,
      at: now().toISOString(),
      ...(scope ? { scope } : {}),
      data: {
        ...(options.app ? { app: options.app } : {}),
        ...(redact(data ?? {}, redactedKeys) as Record<string, unknown>),
      },
    };
    try {
      sink.record(event);
    } catch {
      // A failing sink is never the product's failure.
    }
  };

  return {
    event: (name, data) => record(name, 'info', data),
    warn: (name, data) => record(name, 'warn', data),
    error: (name, error, data) => {
      // The message and stack are never sent: a provider message may carry personal data.
      const safeError = error instanceof Error ? { name: error.name, code: (error as { code?: unknown }).code } : undefined;
      record(name, 'error', { ...data, ...(safeError ? { error: safeError } : {}) });
    },
    child: (childScope) => createTelemetry(sink, options, scope ? `${scope}/${childScope}` : childScope),
  };
}

/** A development sink. Production supplies its own. */
export function consoleSink(target: Pick<Console, 'debug' | 'info' | 'warn' | 'error'> = console): TelemetrySink {
  return {
    record(event) {
      const line = `[${event.level}] ${event.name}${event.scope ? ` (${event.scope})` : ''}`;
      target[event.level === 'debug' ? 'debug' : event.level](line, event.data);
    },
  };
}
