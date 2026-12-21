import { createAuthRuntime } from '@aqar/auth';
import type { DbHandle } from '../services/pgClient';

/**
 * Firebase Auth is the only Firebase product this app uses: it signs people in
 * with Google and gives us an ID token. All CRM data lives in PostgreSQL and is
 * reached through the app's own API (see src/services/pgClient.ts), which
 * verifies that token on every call.
 *
 * The runtime itself is shared (@aqar/auth): this file is the Vite adapter that
 * supplies its environment and keeps the import paths the rest of the app uses.
 */
const env = import.meta.env;

const runtime = createAuthRuntime({
  config: {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  },
  emulatorHost: env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  mode: env.PROD ? 'production' : 'development',
  envNames: {
    apiKey: 'VITE_FIREBASE_API_KEY',
    projectId: 'VITE_FIREBASE_PROJECT_ID',
    appId: 'VITE_FIREBASE_APP_ID',
    emulatorHost: 'VITE_FIREBASE_AUTH_EMULATOR_HOST',
  },
  // Loud in the console for whoever is wiring the deploy, and never thrown: the shell still renders.
  onConfigError: (message) =>
    console.error(
      `${message} Copy .env.example to .env.local and fill in the VITE_FIREBASE_* values from Firebase console > Project settings > Your apps.`,
    ),
});

/** Handle the data client passes around; the API itself is stateless. */
export const db: DbHandle = { kind: 'postgres-api' };

export const auth = runtime.auth;
export const googleProvider = runtime.googleProvider;
/** Empty .env names, in .env.example order. Empty means the app cannot sign anyone in. */
export const missingFirebaseVars = runtime.missing;
export const firebaseConfigError = runtime.configError;
/** False only when a required value is missing. The sign-in screen reads it. */
export const isFirebaseConfigured = runtime.isConfigured;
