'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import { ensureWorkspaceAndSeed } from '../../../features/crm/seedService';
import type { ReferenceDataBundle, Workspace } from '../../../features/crm/types';
import { SettingsView } from '../../../features/settings/SettingsView';

/**
 * The legacy shell renders /settings after sign-in with the workspace record and
 * its reference data already loaded. This gate keeps that order: session,
 * workspace + reference data, then the view.
 */
export function SettingsGate() {
  return (
    <SettingsSession />
  );
}

function SettingsSession() {
  const { authReady, user } = useAuth();
  const [loaded, setLoaded] = useState<{ uid: string; workspace: Workspace; refs: ReferenceDataBundle } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setError(null);
    setLoaded(null);
    void (async () => {
      try {
        // Seeding has to finish first: a new workspace read before its seed commits returns an
        // empty reference bundle, and the screen then shows no sectors, countries or stages.
        const ws = await ensureWorkspaceAndSeed(user.uid, user.email ?? '', user.displayName ?? '');
        const nextRefs = await fetchReferenceData(user.uid);
        if (cancelled) return;
        setLoaded({ uid: user.uid, workspace: ws, refs: nextRefs });
      } catch (err) {
        if (!cancelled) setError(formatAppError(err, 'ar'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!loaded || loaded.uid !== user.uid) return <LoadingState rows={6} />;
  return (
    <SettingsView
      workspace={loaded.workspace}
      refs={loaded.refs}
      onWorkspaceUpdated={async () => { setReload((n) => n + 1); }}
      onRefsChanged={async () => { setReload((n) => n + 1); }}
    />
  );
}
