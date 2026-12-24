/**
 * Shared Firebase Authentication runtime.
 *
 * The host application supplies its configuration: the legacy Vite app reads `import.meta.env`,
 * a Next.js app reads `process.env`. This package reads neither, so there is one implementation
 * instead of one per app. Firebase Auth is the only Firebase product the platform uses; CRM data
 * is reached through the platform API, which verifies the ID token on every call.
 */
import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

export { AuthProvider, useAuth, type AuthContextValue } from './session';

export interface AuthEnvNames {
  apiKey?: string;
  projectId?: string;
  appId?: string;
  emulatorHost?: string;
}

export interface AuthRuntimeInput {
  config: FirebaseOptions;
  emulatorHost?: string;
  mode: 'development' | 'production';
  /** The host's variable names, so the messages name what the reader actually has to set. */
  envNames?: AuthEnvNames;
  /** Where a configuration problem is reported; defaults to console.error. */
  onConfigError?: (message: string) => void;
}

export interface AuthRuntime {
  app: FirebaseApp;
  auth: Auth;
  googleProvider: GoogleAuthProvider;
  missing: string[];
  configError: string | null;
  isConfigured: boolean;
  emulatorUrl: string | null;
}

const DEFAULT_NAMES: Required<AuthEnvNames> = {
  apiKey: 'FIREBASE_API_KEY',
  projectId: 'FIREBASE_PROJECT_ID',
  appId: 'FIREBASE_APP_ID',
  emulatorHost: 'FIREBASE_AUTH_EMULATOR_HOST',
};

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]|::1)(:\d{1,5})?$/;

/**
 * Signing in against the Firebase Auth emulator instead of Google.
 *
 * The rule lives in one function so it can be read at a glance:
 *   * unset -> Google, nothing changes;
 *   * a production build -> refuses, even with the variable set;
 *   * anything but a loopback address -> refuses.
 */
export function resolveAuthEmulatorUrl(
  rawHost: string | undefined,
  mode: 'development' | 'production',
  variableName: string = DEFAULT_NAMES.emulatorHost,
): string | null {
  const host = (rawHost ?? '').trim();
  if (!host) return null;

  if (mode !== 'development') {
    throw new Error(
      `${variableName} is set in a production build. Remove it: a build that ships signs in with Google.`,
    );
  }
  if (!LOOPBACK.test(host)) {
    throw new Error(
      `${variableName} must be a loopback address (127.0.0.1, localhost or [::1]) with an optional port; got "${host}".`,
    );
  }
  return `http://${host}`;
}

/**
 * Build the Auth runtime for one host application.
 *
 * An incomplete web config never throws: the shell still renders, the sign-in screen says what is
 * missing, and every sign-in is refused while `isConfigured` is false. A placeholder API key keeps
 * the Auth handle constructible; nothing reaches the network with it.
 */
/**
 * The authDomain the SDK should talk to.
 *
 * The project's own `firebaseapp.com` domain puts the sign-in helper on a different origin from the
 * app. A browser that partitions storage cannot read the popup's answer back across that boundary,
 * and the SDK reports `popup-closed-by-user` or `popup-blocked` for an account that did nothing
 * wrong. Each app proxies `/__/auth` to that domain in its `vercel.json`, so the helper is reachable
 * on the app's own origin; pointing `authDomain` there keeps the popup, the handler and the app on
 * one origin, which is the arrangement Firebase's redirect best-practices page asks for.
 *
 * An `authDomain` that is not the shared default is left exactly as configured: a project that has
 * already moved its auth domain is not second-guessed here.
 */
function sameOriginAuthDomain(configured: string | undefined): string | undefined {
  if (!configured || typeof window === 'undefined') return configured;
  if (!configured.endsWith('.firebaseapp.com')) return configured;
  return window.location.host;
}

export function createAuthRuntime(input: AuthRuntimeInput): AuthRuntime {
  const names = { ...DEFAULT_NAMES, ...input.envNames };
  const config = { ...input.config, authDomain: sameOriginAuthDomain(input.config.authDomain) };

  const required = [
    [names.apiKey, config.apiKey],
    [names.projectId, config.projectId],
    [names.appId, config.appId],
  ] as const;
  const missing = required.filter(([, value]) => !value).map(([name]) => name);
  const configError =
    missing.length > 0
      ? `Firebase Auth is not configured: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} empty.`
      : null;
  const isConfigured = configError === null;
  if (configError) (input.onConfigError ?? ((message: string) => console.error(message)))(configError);

  const app = getApps().length
    ? getApp()
    : initializeApp({ ...config, apiKey: config.apiKey || 'firebase-not-configured' });
  const auth = getAuth(app);

  const emulatorUrl = resolveAuthEmulatorUrl(input.emulatorHost, input.mode, names.emulatorHost);
  if (emulatorUrl) connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });

  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  return { app, auth, googleProvider, missing, configError, isConfigured, emulatorUrl };
}
