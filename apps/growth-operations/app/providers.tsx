'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { configureApiClient, markDataLayerRejection } from '@aqar/api-client';
import { AuthProvider, createAuthRuntime, useAuth } from '@aqar/auth';
import { I18nProvider, type Locale } from '@aqar/i18n';
import { TenantProvider, type Workspace } from '@aqar/tenant-context';
import { ToastProvider } from '@aqar/ui/toast';
import { ensureWorkspaceAndSeed } from '../features/crm/seedService';

/**
 * The host bindings every authenticated route in this app shares: the Firebase session
 * (from NEXT_PUBLIC_FIREBASE_* env vars, as documented in .env.example), the token-backed
 * API client, locale, toasts, and the presentation-only tenant context.
 * The API verifies the ID token and scopes every statement to the caller's workspace;
 * nothing here derives tenant scope on the client.
 */
export function Providers({
  children,
  initialLocale,
}: {
  children: ReactNode;
  /** The locale the server rendered this document with, read from the `locale` cookie. */
  initialLocale: Locale;
}) {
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
          <WorkspaceTenant>{children}</WorkspaceTenant>
        </ToastProvider>
      </AuthProvider>
    </I18nProvider>
  );
}

/**
 * Supplies the presentation-only tenant context from the same workspace bootstrap the
 * legacy shell runs at startup. Children render immediately; the context fills in when the
 * workspace record arrives, so `useWorkspaceTimezone` follows the workspace instead of
 * pinning the fallback. A failed bootstrap leaves the context empty and the screens keep
 * their named fallback.
 */
function WorkspaceTenant({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const updateSeqRef = useRef(0);

  useEffect(() => {
    if (!user) {
      setWorkspace(null);
      return;
    }
    let cancelled = false;
    const seqAtStart = updateSeqRef.current;
    void ensureWorkspaceAndSeed(user.uid, user.email ?? '', user.displayName ?? '')
      .then((next) => {
        if (!cancelled && updateSeqRef.current === seqAtStart) setWorkspace(next);
      })
      .catch(() => {
        if (!cancelled && updateSeqRef.current === seqAtStart) setWorkspace(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const update = (event: Event) => {
      const next = (event as CustomEvent<Workspace>).detail;
      if (next?.ownerId === user?.uid) {
        updateSeqRef.current += 1;
        setWorkspace(next);
      }
    };
    window.addEventListener('aqar:workspace-updated', update);
    return () => window.removeEventListener('aqar:workspace-updated', update);
  }, [user?.uid]);

  // Keep the provider boundary mounted while the workspace is loading. Swapping a fragment
  // for TenantProvider remounts every descendant and discards in-progress form state.
  return <TenantProvider workspace={workspace}>{children}</TenantProvider>;
}
