'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../features/crm/types';
import { CompaniesView } from '../../../features/companies/CompaniesView';

/**
 * The legacy shell renders /companies after sign-in and loads the workspace
 * reference data before the directory. This gate keeps that order: session,
 * reference data, then the view. The company detail route arrives in the next
 * slice; the navigation target is already the canonical URL.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

export function CompaniesGate() {
  return <CompaniesSession />;
}

function CompaniesSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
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

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!refs) return <LoadingState rows={6} />;
  return (
    <CompaniesView
      refs={refs}
      pageSize={25}
      timezone={WORKSPACE_TIMEZONE}
      initialFilters={{}}
      refreshTick={refreshTick}
      onDataChanged={() => setRefreshTick((current) => current + 1)}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
