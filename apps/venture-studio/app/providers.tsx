'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { createAuthRuntime, AuthProvider, useAuth, type AuthRuntime } from '@aqar/auth';
import { configureApiClient, doc, getDoc, markDataLayerRejection, serverTimestamp, setDoc, type DbHandle } from '@aqar/api-client';
import { I18nProvider, useI18n, type Locale } from '@aqar/i18n';
import { TenantProvider, type Workspace } from '@aqar/tenant-context';
import { ToastProvider } from '@aqar/ui';
import type { User } from 'firebase/auth';

let authRuntime: AuthRuntime | null = null;

function RuntimeStatus({ failed = false }: { failed?: boolean }) {
  const { t } = useI18n();
  return (
    <main className="crm-foundation">
      <section className="crm-foundation-card" aria-live="polite">
        <h1 className="crm-foundation-title">{failed ? t('authConfig.title') : t('app.name')}</h1>
        <p className="crm-foundation-text">
          {failed ? t('authConfig.body') : t('app.loadingWorkspace')}
        </p>
      </section>
    </main>
  );
}

function initializeAuthRuntime(): AuthRuntime {
  if (authRuntime) return authRuntime;

  const nextRuntime = createAuthRuntime({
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
      const user = nextRuntime.auth.currentUser;
      if (!user) throw new Error('auth/session-required');
      return user.getIdToken();
    },
    markRejection: markDataLayerRejection,
  });
  authRuntime = nextRuntime;
  return nextRuntime;
}

const apiDb: DbHandle = { kind: 'postgres-api' };

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function integer(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : fallback;
}

function dateOrNull(value: unknown): Date | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    const parsed = (value as { toDate: () => unknown }).toDate();
    return parsed instanceof Date && Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
}

/**
 * The workspace id is only a lookup key here. The API scopes get() to the uid from the verified
 * Firebase token, so changing this client-side id cannot authorize access to another workspace.
 */
export async function loadAuthenticatedWorkspace(user: User): Promise<Workspace> {
  const workspaceRef = doc(apiDb, 'workspaces', user.uid);
  let row = (await getDoc(workspaceRef)).data();
  if (!row) {
    const ownerEmail = text(user.email, '');
    const ownerName = text(user.displayName, ownerEmail.split('@')[0] || 'Owner');
    await setDoc(workspaceRef, {
      ownerId: user.uid,
      ownerEmail,
      ownerName,
      locale: 'ar',
      timezone: 'Africa/Cairo',
      pageSize: 50,
      seededVersion: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    row = (await getDoc(workspaceRef)).data();
  }
  if (!row) throw new Error('workspace/not-found');

  return {
    id: user.uid,
    ownerId: user.uid,
    ownerEmail: text(row.ownerEmail, user.email ?? ''),
    ownerName: text(row.ownerName, user.displayName ?? ''),
    locale: row.locale === 'en' ? 'en' : 'ar',
    timezone: text(row.timezone, 'Africa/Cairo'),
    pageSize: integer(row.pageSize, 50),
    seededVersion: integer(row.seededVersion, 0),
    createdAt: dateOrNull(row.createdAt),
    updatedAt: dateOrNull(row.updatedAt),
  };
}

type WorkspaceState =
  | { uid: string; status: 'loading' }
  | { uid: string; status: 'ready'; workspace: Workspace }
  | { uid: string; status: 'error' }
  | null;

export function WorkspaceBootstrap({
  children,
  followWorkspaceLocale,
}: {
  children: ReactNode;
  /**
   * Whether the workspace's saved language may set the page's. True only for a browser that has not
   * recorded a language yet: once the `locale` cookie exists it is what the reader last chose, and
   * applying the workspace's value on every load undid a switch made in the header.
   */
  followWorkspaceLocale: boolean;
}) {
  const { user, authReady, signOut } = useAuth();
  const { setLocale, t } = useI18n();
  const [state, setState] = useState<WorkspaceState>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!authReady || !user) {
      setState(null);
      return;
    }

    let current = true;
    setState({ uid: user.uid, status: 'loading' });
    void loadAuthenticatedWorkspace(user)
      .then((workspace) => {
        if (!current) return;
        if (followWorkspaceLocale) setLocale(workspace.locale);
        setState({ uid: user.uid, status: 'ready', workspace });
      })
      .catch(() => {
        if (current) setState({ uid: user.uid, status: 'error' });
      });

    return () => {
      current = false;
    };
  }, [authReady, user, attempt, setLocale, followWorkspaceLocale]);

  if (!authReady || (user && (!state || state.uid !== user.uid || state.status === 'loading'))) {
    return <p role="status">{t('app.loadingWorkspace')}</p>;
  }

  if (!user) return children;

  if (!state || state.uid !== user.uid || state.status !== 'ready') {
    return (
      <section role="alert" className="crm-foundation">
        <p>{t('common.error')}</p>
        <div className="crm-runtime-actions">
          <button className="crm-runtime-button" type="button" onClick={() => setAttempt((value) => value + 1)}>
            {t('common.retry')}
          </button>
          <button className="crm-runtime-button" type="button" onClick={() => void signOut()}>
            {t('app.signOut')}
          </button>
        </div>
      </section>
    );
  }

  return <TenantProvider workspace={state.workspace}>{children}</TenantProvider>;
}

export function AppProviders({
  children,
  initialLocale,
  localeRecorded,
}: {
  children: ReactNode;
  initialLocale: Locale;
  /** Whether the request carried a `locale` cookie, as opposed to falling back to the default. */
  localeRecorded: boolean;
}) {
  // Server-rendered metadata is read from the `locale` cookie, so a language switch in place has to
  // ask the server for the route again; otherwise the page changes language and its title does not.
  const router = useRouter();
  // Built during render, the way the other six applications build it. Creating the runtime in an
  // effect made this the only app whose AuthProvider - and with it the redirect check that the
  // session runs on mount - appeared a render late, behind a loading screen. The session's sign-in
  // control is held until that check settles, so the check has to exist from the first commit, not
  // one commit later.
  const runtime = useMemo<AuthRuntime | null>(() => {
    try {
      return initializeAuthRuntime();
    } catch {
      return null;
    }
  }, []);
  const runtimeFailed = runtime === null;

  if (runtimeFailed) {
    return (
      <I18nProvider initialLocale={initialLocale}>
        <RuntimeStatus failed />
      </I18nProvider>
    );
  }

  if (!runtime) {
    return (
      <I18nProvider initialLocale={initialLocale}>
        <RuntimeStatus />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider initialLocale={initialLocale} onLocaleApplied={() => router.refresh()}>
      <AuthProvider
        auth={runtime.auth}
        googleProvider={runtime.googleProvider}
        configured={runtime.isConfigured}
      >
        <ToastProvider>
          <WorkspaceBootstrap followWorkspaceLocale={!localeRecorded}>{children}</WorkspaceBootstrap>
        </ToastProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
