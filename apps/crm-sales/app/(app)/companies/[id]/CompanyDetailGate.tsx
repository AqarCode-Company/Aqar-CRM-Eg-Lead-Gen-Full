'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../../features/crm/types';
import { CompanyDetailView } from '../../../../features/companies/CompanyDetailView';

/**
 * The legacy shell serves /companies/:id after sign-in and loads the workspace
 * reference data first. The back action returns to the directory, as the
 * legacy shell's state does.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

export function CompanyDetailGate() {
  return <CompanyDetailSession />;
}

function CompanyDetailSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const companyId = typeof params?.id === 'string' ? decodeURIComponent(params.id) : '';
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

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
  return (
    <CompanyDetailView
      companyId={companyId}
      refs={refs}
      timezone={WORKSPACE_TIMEZONE}
      refreshTick={refreshTick}
      onDataChanged={() => setRefreshTick((current) => current + 1)}
      onBack={() => router.push('/companies')}
    />
  );
}
