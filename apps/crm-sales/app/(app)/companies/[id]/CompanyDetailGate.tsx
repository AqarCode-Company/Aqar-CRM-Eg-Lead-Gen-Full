'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useOptionalI18n } from '@aqar/i18n';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../../features/crm/types';
import { useWorkspaceTimezone } from '../../../../features/crm/useWorkspaceTimezone';
import { CompanyDetailView } from '../../../../features/companies/CompanyDetailView';
import { useQuickAdd } from '../../../quick-add';

/**
 * Nothing data-backed before the session is ready, and the sign-in screen instead of a business
 * route when signed out.
 * The workspace reference data loads before the view, and back returns to the directory.
 */
export function CompanyDetailGate() {
  return <CompanyDetailSession />;
}

function CompanyDetailSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const params = useParams<{ id: string }>();
  const companyId = typeof params?.id === 'string' ? decodeURIComponent(params.id) : '';
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const { locale } = useOptionalI18n();
  const [error, setError] = useState<unknown>(null);
  const workspaceTimezone = useWorkspaceTimezone(user?.uid);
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
        if (!cancelled) setError(err);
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
  if (error) return <ErrorState message={formatAppError(error, locale)} onRetry={() => setReload((n) => n + 1)} />;
  if (workspaceTimezone.error) {
    return <ErrorState message={workspaceTimezone.error} onRetry={workspaceTimezone.retry} />;
  }
  if (!refs || !workspaceTimezone.timezone) return <LoadingState rows={6} />;
  return (
    <CompanyDetailView
      companyId={companyId}
      refs={refs}
      timezone={workspaceTimezone.timezone}
      refreshTick={refreshTick + (quickAdd?.dataVersion ?? 0)}
      onDataChanged={() => setRefreshTick((current) => current + 1)}
      onBack={() => router.push('/companies')}
    />
  );
}
