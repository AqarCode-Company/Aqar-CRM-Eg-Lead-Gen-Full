/**
 * Where the API sends its ID-token check.
 *
 * In production that is Google's Identity Toolkit. A developer can point it at the Firebase Auth
 * emulator instead by setting FIREBASE_AUTH_EMULATOR_HOST, which is the same variable name the
 * official Admin SDK uses. The whole affordance lives in this one file so it can be read in a
 * single sitting:
 *
 *   * no variable set -> production URL, nothing changes;
 *   * NODE_ENV=production -> refuses, even with the variable set;
 *   * anything but a loopback address -> refuses, so a stray value can never aim a deploy at a
 *     remote host that answers token lookups;
 *   * when it does accept, the token is still checked against a running auth service (the
 *     emulator), so nothing here trusts a token without asking.
 */

const PRODUCTION_BASE = 'https://identitytoolkit.googleapis.com';

/** The Auth emulator serves Identity Toolkit under this prefix on its own port. */
const EMULATOR_PATH = '/identitytoolkit.googleapis.com';

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]|::1)(:\d{1,5})?$/;

export function resolveIdentityToolkitBase(env: { host?: string; nodeEnv?: string }): string {
  const rawHost = (env.host ?? '').trim();
  if (!rawHost) return PRODUCTION_BASE;

  if ((env.nodeEnv ?? '').trim() === 'production') {
    throw new Error(
      'FIREBASE_AUTH_EMULATOR_HOST is set in a production process. Remove it: production verifies tokens against Google, never an emulator.',
    );
  }
  if (!LOOPBACK.test(rawHost)) {
    throw new Error(
      `FIREBASE_AUTH_EMULATOR_HOST must be a loopback address (127.0.0.1, localhost or [::1]) with an optional port; got "${rawHost}".`,
    );
  }
  return `http://${rawHost}${EMULATOR_PATH}`;
}

/** The URL the API posts `accounts:lookup` to, given the process environment. */
export function identityToolkitLookupUrl(apiKey: string): string {
  const base = resolveIdentityToolkitBase({
    host: process.env.FIREBASE_AUTH_EMULATOR_HOST,
    nodeEnv: process.env.NODE_ENV,
  });
  return `${base}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
}
