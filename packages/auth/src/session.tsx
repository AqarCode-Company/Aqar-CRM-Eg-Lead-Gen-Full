/**
 * The Firebase session provider.
 *
 * The host supplies its runtime handles (`auth`, `googleProvider`, `configured`) so this package
 * stays independent of the host's environment. Error values are translation keys, never provider
 * sentences: the screen words them.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithRedirect,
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
  /**
   * True once the redirect result of a previous trip has been read.
   *
   * `getRedirectResult` and `signInWithPopup` share one popup/redirect resolver inside the SDK. A
   * popup started while the redirect check is still in flight is torn down by that check, and the
   * SDK reports the teardown as `auth/popup-closed-by-user` - so the first press after a page load
   * fails with a message about the person closing a window they did not close, and the second press
   * works because the check has finished. The sign-in control waits for this flag instead.
   */
  redirectChecked: boolean;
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

/**
 * Whether the browser refused the popup rather than the person closing it.
 *
 * `auth/popup-blocked` is the browser's own refusal; `auth/popup-closed-by-user` and
 * `auth/cancelled-popup-request` are the person's, and those must not send anyone through a
 * redirect they did not ask for.
 */
function isPopupBlocked(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'auth/popup-blocked';
}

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
  const [redirectChecked, setRedirectChecked] = useState(false);

  useEffect(() => {
    // With no usable config there is nobody to hear from, and subscribing would only log provider
    // noise. The screen is told it is ready with no user, and the sign-in card says why.
    if (!configured) {
      setAuthReady(true);
      setRedirectChecked(true);
      return;
    }
    // A redirect sign-in comes back to this page with the answer in the URL. Reading it here is
    // what completes the session after the browser leaves and returns; without it the trip ends on
    // a signed-out screen and the person has to try again.
    void getRedirectResult(auth)
      .catch((err: unknown) => {
        setAuthError('authError.generic');
        if (err instanceof Error && typeof console !== 'undefined') console.error('Google redirect sign-in failed:', err.message);
      })
      // Whatever the answer, the check is over: only then may a popup start.
      .finally(() => setRedirectChecked(true));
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
      // Nothing is awaited before this call. A popup opened after an await has lost its connection
      // to the click, and the browser refuses it as if it were never asked for; that refusal is
      // auth/popup-blocked, and it happens for every account rather than for one.
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (isPopupBlocked(err)) {
        // The same provider and the same account by the other road. The session lands when the
        // browser comes back, which the redirect result above reads.
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          if (redirectErr instanceof Error && typeof console !== 'undefined') {
            console.error('Google redirect sign-in failed:', redirectErr.message);
          }
        }
      }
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
      redirectChecked,
      signInWithGoogle,
      signInWithEmail,
      sendPasswordReset,
      signOut,
    }),
    [user, authReady, configured, signingIn, authError, redirectChecked, signInWithGoogle, signInWithEmail, sendPasswordReset, signOut],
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
