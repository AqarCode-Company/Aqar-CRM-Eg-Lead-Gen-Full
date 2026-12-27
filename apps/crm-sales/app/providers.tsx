'use client';
import { useMemo, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { configureApiClient, markDataLayerRejection } from '@aqar/api-client';
import { AuthProvider, createAuthRuntime } from '@aqar/auth';
import { I18nProvider, type Locale } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import { QuickAddProvider } from './quick-add';

/**
 * The host bindings every authenticated route in this app shares: the Firebase session
 * (from NEXT_PUBLIC_FIREBASE_* env vars, as documented in .env.example), the token-backed
 * API client, locale, and toasts. The API verifies the ID token and scopes every statement
 * to the caller's workspace; nothing here derives tenant scope on the client.
 */
export function Providers({ children, initialLocale }: { children: ReactNode; initialLocale: Locale }) {
  // Server-rendered metadata is read from the `locale` cookie, so a language switch in place has to
  // ask the server for the route again; otherwise the page changes language and its title does not.
  const router = useRouter();
  const runtime = useMemo(() => {
    const created = createAuthRuntime({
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
    });
    configureApiClient({
      baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL || '/api/db',
      getToken: async () => {
        const user = created.auth.currentUser;
        if (!user) throw new Error('Not signed in');
        return user.getIdToken();
      },
      markRejection: markDataLayerRejection,
    });
    return created;
  }, []);

  return (
    <I18nProvider initialLocale={initialLocale} onLocaleApplied={() => router.refresh()}>
      <AuthProvider auth={runtime.auth} googleProvider={runtime.googleProvider} configured={runtime.isConfigured}>
        <ToastProvider>
          <QuickAddProvider>{children}</QuickAddProvider>
        </ToastProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
