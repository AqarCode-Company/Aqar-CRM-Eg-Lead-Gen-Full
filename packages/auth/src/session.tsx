/**
 * The Firebase session provider.
 *
 * The host supplies its runtime handles (`auth`, `googleProvider`, `configured`) so this package
 * stays independent of the host's environment. Error values are translation keys, never provider
 * sentences: the screen words them.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
  type GoogleAuthProvider,
  type User,
} from 'firebase/auth';

export interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  /** False when a required Firebase value is empty: the shell says so instead of a blank page. */
  authConfigured: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  /**
   * Ask the provider to email a reset link. Resolves when the request was accepted - not when the
   * address exists: with enumeration protection on, an unknown address is accepted the same way, so
   * the screen says "if that address has an account" rather than confirming one.
   *
   * Resolves `false` when the runtime is not configured - nothing was sent, so the caller must not
   * show its success state - and throws on a provider refusal, after recording the wording key.
   */
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  auth,
  googleProvider,
  configured,
}: {
  children: React.ReactNode;
  auth: Auth;
  googleProvider: GoogleAuthProvider;
  configured: boolean;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    // With no usable config there is nobody to hear from, and subscribing would only log provider
    // noise. The screen is told it is ready with no user, and the sign-in card says why.
    if (!configured) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, [auth, configured]);

  const signInWithGoogle = useCallback(async () => {
    if (!configured) {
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
  }, [auth, configured, googleProvider]);

  /**
   * Email and password, for the account a Meta reviewer signs in with. Firebase only lets an address
   * sign in when it exists in the project, so this opens no public door: the accounts that can use it
   * are the ones created in the console.
   */
  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!configured) {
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
    },
    [auth, configured],
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      if (!configured) {
        setAuthError('authError.notConfigured');
        return false;
      }
      setSigningIn(true);
      setAuthError(null);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        return true;
      } catch (err) {
        const code = (err as { code?: string }).code ?? '';
        const raw = (err as { message?: string }).message ?? String(err);
        // A malformed address is the one case the reader can fix, so it gets its own sentence.
        const messageAr = /invalid-email/.test(code)
          ? 'authError.invalidEmail'
          : /too-many-requests/.test(code)
            ? 'authError.tooManyAttempts'
            : 'authError.generic';
        setAuthError(messageAr);
        if (raw && typeof console !== 'undefined') console.error('Password reset failed:', code || raw);
        throw err;
      } finally {
        setSigningIn(false);
      }
    },
    [auth, configured],
  );

  const signOut = useCallback(async () => {
    if (!configured) return;
    await firebaseSignOut(auth);
  }, [auth, configured]);

  // One value object per change, not one per render. Without this every consumer that puts
  // `user` in an effect's dependency list re-runs that effect whenever the provider renders for
  // any reason at all - which is how a screen refetches its whole table on an unrelated state
  // change, and how a retry button that bumps a counter ends up firing five requests.
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      authConfigured: configured,
      signingIn,
      authError,
      signInWithGoogle,
      signInWithEmail,
      sendPasswordReset,
      signOut,
    }),
    [user, authReady, configured, signingIn, authError, signInWithGoogle, signInWithEmail, sendPasswordReset, signOut],
  );

  return (
    <AuthContext.Provider value={value}>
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
