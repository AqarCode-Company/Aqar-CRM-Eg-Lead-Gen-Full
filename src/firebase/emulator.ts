/**
 * Signing in against the Firebase Auth emulator instead of Google.
 *
 * The app is built and shipped with `VITE_FIREBASE_AUTH_EMULATOR_HOST` unset, so it signs people in
 * with Google exactly as before. A developer who is working locally sets that variable and the
 * client connects to the emulator running on the same machine. The rule for when that is allowed
 * lives here, in one function, so it can be read at a glance:
 *
 *   * unset -> Google, nothing changes;
 *   * a production build -> refuses, even with the variable set;
 *   * anything but a loopback address -> refuses.
 */

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]|::1)(:\d{1,5})?$/;

export function resolveAuthEmulatorUrl(
  rawHost: string | undefined,
  mode: 'development' | 'production',
): string | null {
  const host = (rawHost ?? '').trim();
  if (!host) return null;

  if (mode !== 'development') {
    throw new Error(
      'VITE_FIREBASE_AUTH_EMULATOR_HOST is set in a production build. Remove it: a build that ships signs in with Google.',
    );
  }
  if (!LOOPBACK.test(host)) {
    throw new Error(
      `VITE_FIREBASE_AUTH_EMULATOR_HOST must be a loopback address (127.0.0.1, localhost or [::1]) with an optional port; got "${host}".`,
    );
  }
  return `http://${host}`;
}
