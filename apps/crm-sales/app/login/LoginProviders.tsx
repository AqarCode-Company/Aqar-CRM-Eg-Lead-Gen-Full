'use client';
import { useMemo, type ReactNode } from 'react';
import { AuthProvider, createAuthRuntime } from '@aqar/auth';
import { I18nProvider, type Locale } from '@aqar/i18n';

/**
 * Host wiring for the shared sign-in screen. The Firebase web config comes from the
 * environment under NEXT_PUBLIC_ names (the legacy Vite app reads the same values as
 * VITE_FIREBASE_*); an unset value leaves the runtime unconfigured and the screen says so.
 */
export function LoginProviders({
  children,
  initialLocale,
}: {
  children: ReactNode;
  /** The locale the server rendered this route with, from the `locale` cookie. */
  initialLocale: Locale;
}) {
  const runtime = useMemo(
    () =>
      createAuthRuntime({
        config: {
          apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
          messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
          appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        },
        emulatorHost: process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
        mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
        envNames: {
          apiKey: 'NEXT_PUBLIC_FIREBASE_API_KEY',
          projectId: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
          appId: 'NEXT_PUBLIC_FIREBASE_APP_ID',
          emulatorHost: 'NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST',
        },
      }),
    [],
  );

  return (
    <I18nProvider initialLocale={initialLocale}>
      <AuthProvider auth={runtime.auth} googleProvider={runtime.googleProvider} configured={runtime.isConfigured}>
        {children}
      </AuthProvider>
    </I18nProvider>
  );
}
