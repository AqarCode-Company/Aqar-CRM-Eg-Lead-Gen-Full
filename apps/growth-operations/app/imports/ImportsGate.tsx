'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { fetchReferenceData } from '../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../features/crm/types';
import { ImportsView } from '../../features/imports/ImportsView';

/**
 * The legacy shell renders /imports after sign-in with the reference data loaded,
 * because the import mapping offers sectors, regions and stages. The gate keeps
 * that order; the workspace timezone default matches the other routes.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

export function ImportsGate() {
  return (
    <Providers>
      <ImportsSession />
    </Providers>
  );
}

function ImportsSession() {
  const { authReady, user } = useAuth();
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setError(null);
    void fetchReferenceData(user.uid)
      .then((next) => {
        if (!cancelled) setRefs(next);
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
  if (!refs) return <LoadingState rows={6} />;
  return <ImportsView refs={refs} timezone={WORKSPACE_TIMEZONE} onDataChanged={() => {}} />;
}
