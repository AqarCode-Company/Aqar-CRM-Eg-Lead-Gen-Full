import type { ReactNode } from 'react';
import { AuthProvider as SharedAuthProvider, useAuth } from '@aqar/auth';
import { auth, firebaseConfigError, googleProvider } from './config';

/**
 * Vite adapter for the shared session provider: it supplies this app's runtime handles and keeps
 * the import path every screen already uses. The provider and its hooks live in `@aqar/auth`.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <SharedAuthProvider auth={auth} googleProvider={googleProvider} configured={!firebaseConfigError}>
      {children}
    </SharedAuthProvider>
  );
}

export { useAuth };
