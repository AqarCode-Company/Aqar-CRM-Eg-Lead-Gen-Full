'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../features/crm/types';
import { ImportsView } from '../../../features/imports/ImportsView';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';

/**
 * The legacy shell renders /imports after sign-in with the reference data loaded,
 * because the import mapping offers sectors, regions and stages. The gate keeps that order.
 */

export function ImportsGate() {
  return (
    <ImportsSession />
  );
}

function ImportsSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  const [loadedRefs, setLoadedRefs] = useState<{ uid: string; data: ReferenceDataBundle } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setError(null);
    // Keep the bundle already loaded while the re-read is in flight. Clearing it renders
    // LoadingState, which unmounts ImportsView and throws away the parsed file, the step and the
    // batch that was just imported. It is cleared only when the signed-in user changes.
    setLoadedRefs((current) => (current && current.uid === user.uid ? current : null));
    void fetchReferenceData(user.uid)
      .then((next) => {
        if (!cancelled) setLoadedRefs({ uid: user.uid, data: next });
      })
      .catch((err) => {
        if (!cancelled) setError(formatAppError(err, 'ar'));
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  const refs = loadedRefs?.uid === user.uid ? loadedRefs.data : null;
  if (!refs) return <LoadingState rows={6} />;
  // An import and an undo both change what the rest of the app reads, so the bundle this gate
  // owns is re-read rather than left stale behind a no-op. The list of companies is not held here;
  // the screens that show it read it themselves.
  return (
    <ImportsView
      refs={refs}
      timezone={timezone}
      onDataChanged={() => setReload((n) => n + 1)}
    />
  );
}
