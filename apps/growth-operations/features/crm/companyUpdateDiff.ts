/**
 * The company edit form writes a diff, not the whole record.
 *
 * Writing every field meant a field that opened blank (an unrecognised location label, a
 * reference row missing from the loaded bundle) was written back as null, silently erasing
 * data the user never touched. A diff can only ever change what actually changed, and an
 * empty value now reaches the database only when the user cleared a field that had a value.
 */

type Plain = Record<string, unknown>;

function asMillis(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') {
      try {
        return fn.call(value);
      } catch {
        return null;
      }
    }
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const seconds = (value as { seconds?: number }).seconds;
    if (typeof seconds === 'number') return seconds * 1000;
  }
  return null;
}

function isTimestampLike(value: unknown): boolean {
  return (
    value instanceof Date ||
    (typeof value === 'object' &&
      value !== null &&
      ('toMillis' in value || 'seconds' in value))
  );
}

function sameValue(a: unknown, b: unknown): boolean {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return true;
  if (aEmpty !== bEmpty) return false;

  if (isTimestampLike(a) || isTimestampLike(b)) return asMillis(a) === asMillis(b);

  if (Array.isArray(a) || Array.isArray(b)) {
    const left = Array.isArray(a) ? a : [];
    const right = Array.isArray(b) ? b : [];
    if (left.length !== right.length) return false;
    return left.every((item, index) => sameValue(item, right[index]));
  }

  if (typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  return a === b;
}

export interface CompanyUpdateDiffResult<T extends Plain> {
  /** Only the fields whose value differs from the stored record. */
  changed: Partial<T>;
  /** Fields the caller always wants written when anything changed (search text, updatedAt). */
  derivedKeys: string[];
}

/**
 * @param next   the complete field set the form would write
 * @param prev   the stored record
 * @param derived keys that are recomputed rather than user-entered; they are written only
 *                when at least one of the fields they are derived from changed
 * @param derivedFrom  maps each derived key to the fields it is computed from
 */
export function buildCompanyUpdateDiff<T extends Plain>(
  next: T,
  prev: Plain,
  derived: Record<string, string[]>,
): CompanyUpdateDiffResult<T> {
  const changed: Partial<T> = {};
  const derivedKeys: string[] = [];

  for (const [key, value] of Object.entries(next)) {
    if (key in derived) continue;
    if (sameValue(value, prev[key])) continue;
    (changed as Plain)[key] = value;
  }

  const anythingChanged = Object.keys(changed).length > 0;
  for (const [derivedKey, sources] of Object.entries(derived)) {
    // A derived key with no sources is bookkeeping that rides along with any real change
    // (the search text, the updated timestamp); one with sources is rewritten only when a
    // field it is computed from changed.
    const touched =
      sources.length === 0
        ? anythingChanged
        : sources.some((source) => Object.prototype.hasOwnProperty.call(changed, source));
    if (touched) derivedKeys.push(derivedKey);
  }

  return { changed, derivedKeys };
}
