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

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
  throw new Error(
    'Firebase Auth is not configured. Copy .env.example to .env and fill in the VITE_FIREBASE_* values from Firebase console > Project settings > Your apps.',
  );
}

const app = initializeApp(firebaseConfig);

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
