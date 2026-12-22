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

/**
 * What may leave the application.
 *
 * Redaction here is structural, not a list of known-bad names. A list is a losing game: the next
 * payload calls the same field `refreshToken`, `api_key` or `client_secret`, and the list was only
 * ever right about the names someone remembered. So a key is split into its words (camelCase,
 * snake_case, kebab-case, dots) and each word is matched against the credential and personal-data
 * vocabulary below, and a value is matched against the shapes a credential or a personal identifier
 * has, whatever the field is called. A field this package has never seen still loses its value if
 * the value looks like a secret or a person.
 */

/** Words that make a key name sensitive, in any casing or separator style. */
export const SENSITIVE_KEY_WORDS: readonly string[] = [
  // credentials
  'password',
  'passwd',
  'pwd',
  'passphrase',
  'secret',
  'token',
  'key',
  'apikey',
  'auth',
  'authorization',
  'bearer',
  'cookie',
  'session',
  'sid',
  'otp',
  'pin',
  'cvv',
  'cvc',
  'credential',
  'credentials',
  'signature',
  'sig',
  // personal data
  'email',
  'mail',
  'phone',
  'mobile',
  'msisdn',
  'tel',
  'ssn',
  'nid',
  'national',
  'passport',
  'iban',
  'account',
  'card',
  'pan',
  'dob',
  'birth',
  'address',
  'postal',
  'zip',
  'ip',
] as const;

/** Compound names whose parts do not match on their own once separators are gone. */
const SENSITIVE_KEY_COMPOUNDS = new Set([
  'apikey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'clientsecret',
  'privatekey',
  'secretkey',
  'sessionid',
  'phonenumber',
  'emailaddress',
  'nationalid',
  'cardnumber',
  'accountnumber',
  'ipaddress',
  'sortcode',
  'taxid',
]);

/**
 * Key names redacted on top of the structural rule, for a caller that knows a field name the rule
 * cannot recognise. Empty by default: the rule is what makes the default safe, and a name added
 * here only covers the payloads that use that name.
 */
export const DEFAULT_REDACTED_KEYS: readonly string[] = [];

/** Dotted lowercase names, e.g. `auth.sign_in_failed`. At least one dot keeps names grouped. */
export const EVENT_NAME = /^[a-z][a-z0-9]*(\.[a-z0-9_-]+){1,4}$/;

export interface TelemetryOptions {
  /** The application this event came from, recorded on every event. */
  app?: string;
  now?: () => Date;
  /** Extra key names to redact, on top of the structural rule. */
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
const SENSITIVE_WORDS = new Set(SENSITIVE_KEY_WORDS);

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/** True when the key names a credential or personal data, however it is spelled. */
export function isSensitiveKey(key: string): boolean {
  const words = keyWords(key);
  if (words.some((word) => SENSITIVE_WORDS.has(word))) return true;
  return SENSITIVE_KEY_COMPOUNDS.has(words.join(''));
}

/** Values that are a credential whatever the field is called. */
const SECRET_SHAPES: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /^(bearer|basic|token)\s+\S+/i,
  /\bey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /^(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}/,
  /^gh[pousr]_[A-Za-z0-9]{20,}/,
  /^xox[baprs]-[A-Za-z0-9-]{10,}/,
  /^AKIA[0-9A-Z]{16}$/,
  /^AIza[0-9A-Za-z_-]{35}$/,
  /^sk-[A-Za-z0-9]{20,}$/,
];

function digitsOf(value: string): string {
  return value.replace(/\D/g, '');
}

/** True when the value is a personal identifier or a credential, whatever the field is called. */
export function isSensitiveValue(value: string): boolean {
  if (SECRET_SHAPES.some((shape) => shape.test(value))) return true;
  // An email address, a phone number, an IBAN, a card number: shapes a person can be identified by.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return true;
  if (/^\+?[\d\s().-]{7,}$/.test(value)) {
    const digits = digitsOf(value);
    if (digits.length >= 8 && digits.length <= 19) return true;
  }
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(value)) return true;
  // An opaque token: long, mixed, and not one of the identifier shapes below.
  if (value.length >= 32 && /^[A-Za-z0-9+/=_-]+$/.test(value)) {
    if (/^[0-9a-f]+$/i.test(value)) return false; // a hex digest is an identifier, not a credential
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return false;
    return /[A-Za-z]/.test(value) && /\d/.test(value);
  }
  return false;
}

/** Deep copy with credential and personal-data keys and values removed. */
export function redact(value: unknown, redactedKeys: readonly string[] = DEFAULT_REDACTED_KEYS, maxDepth = 5): unknown {
  const extra = new Set(redactedKeys.map((key) => key.toLowerCase()));
  const seen = new WeakSet<object>();

  const walk = (item: unknown, depth: number): unknown => {
    if (item === null || item === undefined) return item;
    if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint') return String(item);
    if (typeof item === 'string') return isSensitiveValue(item) ? OMITTED : item;
    if (typeof item !== 'object') return item;
    if (depth >= maxDepth) return DEPTH_LIMIT;
    if (seen.has(item as object)) return '[circular]';
    seen.add(item as object);
    if (Array.isArray(item)) return item.map((entry) => walk(entry, depth + 1));
    if (item instanceof Date) return item.toISOString();
    if (item instanceof Error) return { name: item.name, code: (item as { code?: unknown }).code ?? undefined };
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(item as Record<string, unknown>)) {
      output[key] =
        extra.has(key.toLowerCase()) || isSensitiveKey(key) ? OMITTED : walk(entry, depth + 1);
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
