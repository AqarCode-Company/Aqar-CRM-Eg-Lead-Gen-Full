import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { resolveAuthEmulatorUrl } from './emulator';
import type { DbHandle } from '../services/pgClient';

/**
 * Firebase Auth is the only Firebase product this app uses: it signs people in
 * with Google and gives us an ID token. All CRM data lives in PostgreSQL and is
 * reached through the app's own API (see src/services/pgClient.ts), which
 * verifies that token on every call.
 */
const env = import.meta.env;

const firebaseConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/**
 * The three values Auth cannot start without, paired with the .env name the reader has to fill.
 * A key alone is enough for the console to open the project, so the check stays on these three.
 */
const REQUIRED_FIREBASE_VARS: readonly (readonly [string, string | undefined])[] = [
  ['VITE_FIREBASE_API_KEY', firebaseConfig.apiKey],
  ['VITE_FIREBASE_PROJECT_ID', firebaseConfig.projectId],
  ['VITE_FIREBASE_APP_ID', firebaseConfig.appId],
];

/** Empty .env names, in .env.example order. Empty means the app cannot sign anyone in. */
export const missingFirebaseVars: string[] = REQUIRED_FIREBASE_VARS.filter(([, value]) => !value).map(
  ([name]) => name,
);

/**
 * Set when the web config is incomplete. This used to throw here, which killed the module before
 * React could mount and left a blank page with the reason only in the console. The app now mounts and
 * says what is missing, and AuthProvider refuses every sign-in while this is set.
 */
export const firebaseConfigError: string | null =
  missingFirebaseVars.length > 0
    ? `Firebase Auth is not configured: ${missingFirebaseVars.join(', ')} ${
        missingFirebaseVars.length === 1 ? 'is' : 'are'
      } empty.`
    : null;

/** False only when a required value is missing. The sign-in screen reads it. */
export const isFirebaseConfigured = firebaseConfigError === null;

if (firebaseConfigError) {
  // Loud in the console for whoever is wiring the deploy, and never thrown: the shell still renders.
  console.error(
    `${firebaseConfigError} Copy .env.example to .env.local and fill in the VITE_FIREBASE_* values from Firebase console > Project settings > Your apps.`,
  );
}

/**
 * Auth refuses to construct with an empty apiKey (`auth/invalid-api-key`), which would put the blank
 * page straight back. A placeholder keeps the handle constructible, and nothing reaches the network
 * with it: every sign-in is refused while `firebaseConfigError` is set.
 */
const PLACEHOLDER_API_KEY = 'firebase-not-configured';

const app = initializeApp({
  ...firebaseConfig,
  apiKey: firebaseConfig.apiKey || PLACEHOLDER_API_KEY,
});

/** Handle the data client passes around; the API itself is stateless. */
export const db: DbHandle = { kind: 'postgres-api' };

export const auth = getAuth(app);

// Local work only: a development build with VITE_FIREBASE_AUTH_EMULATOR_HOST set signs in against
// the Firebase Auth emulator. Every other build, and every value that is not loopback, is refused
// by resolveAuthEmulatorUrl before it can touch the client.
const authEmulatorUrl = resolveAuthEmulatorUrl(
  env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  import.meta.env.PROD ? 'production' : 'development',
);
if (authEmulatorUrl) {
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
