import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut as firebaseSignOut, User } from 'firebase/auth';
import { auth, firebaseConfigError, googleProvider } from './config';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  /** False when a required VITE_FIREBASE_* value is empty: the shell says so instead of a blank page. */
  authConfigured: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    // With no usable config there is nobody to hear from, and subscribing would only log provider
    // noise. The screen is told it is ready with no user, and the sign-in card says why.
    if (firebaseConfigError) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (firebaseConfigError) {
      setAuthError('authError.notConfigured');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      // The provider's wording never reaches the screen; the card says it in Arabic from this key.
      setAuthError('authError.generic');
      if (err instanceof Error && typeof console !== 'undefined') console.error('Google sign-in failed:', err.message);
    } finally {
      setSigningIn(false);
    }
  }, []);

  /**
   * Email and password, for the account a Meta reviewer signs in with. Firebase only lets an address
   * sign in when it exists in the project, so this opens no public door: the accounts that can use it
   * are the ones created in the console.
   */
  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (firebaseConfigError) {
      setAuthError('authError.notConfigured');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      // Only for the console: the message can be a provider string or a payload, never a sentence for him.
      const raw = (err as { message?: string }).message ?? String(err);
      // The provider's wording never reaches the screen; the card says it in Arabic.
      const messageAr = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)
        ? 'authError.wrongCredentials'
        : /too-many-requests/.test(code)
          ? 'authError.tooManyAttempts'
          : 'authError.generic';
      setAuthError(messageAr);
      if (raw && typeof console !== 'undefined') console.error('Sign-in failed:', code || raw);
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (firebaseConfigError) return;
    await firebaseSignOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        authConfigured: !firebaseConfigError,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
