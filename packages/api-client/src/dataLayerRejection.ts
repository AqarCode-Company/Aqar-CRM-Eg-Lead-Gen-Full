/**
 * Which unhandled rejections belong to this app's data layer.
 *
 * A promise that rejects with nobody listening reaches the window as an `unhandledrejection`, and the
 * view boundary used to answer every one of them the same way: replace the route with the error card.
 * That is the right answer for a read or a write of ours that failed and was never handled, because the
 * screen has nothing to show and would otherwise spin forever. It is the wrong answer for the rest of
 * what can reject in a browser: an extension, a third-party script, a permission prompt the reader
 * dismissed, a request the app itself cancelled. Those are not this app's failures, and taking a route
 * down for one of them is worse than the failure.
 *
 * So the data layer marks its own rejections here, at the two points every one of them passes through:
 * the API transport in `services/pgClient` and the service error wrapper in `firebase/errors`. The view
 * boundary takes a route down only for a marked rejection that is a real `Error` carrying a stack. A
 * browser can reject with anything at all, including `undefined` and a plain object, and an error card
 * built from `String(undefined)` tells nobody anything.
 */

const DATA_LAYER = Symbol.for('aqar.dataLayerRejection');

/** Errors the marker could not be attached to, for the reasons the language allows (a frozen object). */
const marked = new WeakSet<object>();

/**
 * Mark a rejection as this app's data layer failing. Returns the same value, so a throw site reads
 * `throw markDataLayerRejection(error)` without changing what it throws.
 */
export function markDataLayerRejection<T>(reason: T): T {
  if (reason && typeof reason === 'object') {
    try {
      Object.defineProperty(reason, DATA_LAYER, { value: true, enumerable: false, configurable: true });
    } catch {
      marked.add(reason);
    }
  }
  return reason;
}

/** True only for a marked rejection with a stack: the one kind that may take a route down. */
export function isDataLayerRejection(reason: unknown): reason is Error {
  if (!(reason instanceof Error)) return false;
  const { stack } = reason;
  if (typeof stack !== 'string' || !stack.trim()) return false;
  return marked.has(reason) || (reason as unknown as Record<symbol, unknown>)[DATA_LAYER] === true;
}
