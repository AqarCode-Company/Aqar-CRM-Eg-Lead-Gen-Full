'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { useOptionalI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../features/crm/types';
import { ImportsView } from '../../../features/imports/ImportsView';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';

/**
 * Nothing data-backed before the session is ready, and the sign-in screen instead of a business
 * route when signed out.
 * The reference data loads first, because the import mapping offers sectors, regions and stages.
 */

export function ImportsGate() {
  return (
    <ImportsSession />
  );
}

function ImportsSession() {
  const { authReady, user } = useAuth();
  const { locale } = useOptionalI18n();
  const timezone = useWorkspaceTimezone();
  const [loadedRefs, setLoadedRefs] = useState<{ uid: string; data: ReferenceDataBundle } | null>(null);
  const [error, setError] = useState<unknown>(null);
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
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state !== 'ready') {
    // Signed out goes to the sign-in route; the unconfigured state this app never reports
    // shows the loading state rather than a data route. `!== 'ready'` is what narrows the
    // union, so the code below can read the signed-in principal without a cast.
    if (gate.state === 'signed-out') redirect('/sign-in');
    return <LoadingState rows={6} />;
  }
  if (error) return <ErrorState message={formatAppError(error, locale)} onRetry={() => setReload((n) => n + 1)} />;
  const refs = loadedRefs && loadedRefs.uid === gate.user.uid ? loadedRefs.data : null;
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
