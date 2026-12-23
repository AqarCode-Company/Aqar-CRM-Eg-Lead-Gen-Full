'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { HomeView } from '../../features/home/HomeView';
import { fetchWorkspaceSummary, type WorkspaceSummary } from '../../features/workspace/workspaceService';

/**
 * The home route's session gate.
 *
 * It keeps the order the other applications keep: nothing data-backed before the session is ready,
 * the sign-in screen instead of the screen itself when signed out, and one read of the workspace
 * the session belongs to before the home renders. A read that fails is a visible error with a
 * retry, not an empty page.
 */
export function HomeGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const [loaded, setLoaded] = useState<{ uid: string; workspace: WorkspaceSummary } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!authReady || !authConfigured || !user) {
      setLoaded(null);
      setFailure(null);
      return;
    }
    let cancelled = false;
    setFailure(null);
    // The workspace is the signed-in user's own record; a different user clears it rather than
    // showing the previous account's values while the new read is in flight.
    setLoaded((current) => (current && current.uid === user.uid ? current : null));
    void fetchWorkspaceSummary(user.uid, {
      email: user.email ?? null,
      displayName: user.displayName ?? null,
    })
      .then((workspace) => {
        if (!cancelled) setLoaded({ uid: user.uid, workspace });
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, authConfigured, user, reload]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!authConfigured) {
    return (
      <main className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </main>
    );
  }
  if (!user) return <LoginScreen />;
  if (failure) {
    return (
      <main className="crm-foundation">
        <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
      </main>
    );
  }
  const workspace = loaded?.uid === user.uid ? loaded.workspace : null;
  if (!workspace) return <LoadingState rows={6} />;
  return <HomeView workspace={workspace} locale={locale} />;
}
