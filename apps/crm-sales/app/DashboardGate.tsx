'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../features/crm/crmService';
import type { ReferenceDataBundle } from '../features/crm/types';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { DashboardView } from '../features/dashboard/DashboardView';
import { useQuickAdd } from './quick-add';

/**
 * The legacy shell serves the dashboard at / and loads the workspace reference
 * data before rendering it. This gate keeps that order: session, reference
 * data, then the view. Navigation targets are the canonical legacy URLs; the
 * companies route arrives in a later slice, and the dashboard's filter
 * arguments will deep-link there once it does.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

/**
 * The dashboard tiles that belong to another application.
 *
 * `imports` and `reports` are growth-operations screens; this application has no route for either,
 * so a push to `/imports` here lands on the not-found page while the legacy dashboard opened the
 * real screen. They are links across applications, not routes inside this one.
 */
const GROWTH_OPERATIONS = DEFAULT_APP_URLS['growth-operations'];

function openDashboardRoute(route: string, push: (path: string) => void): void {
  if (route === 'imports' || route === 'reports') {
    window.location.assign(`${GROWTH_OPERATIONS}/${route}`);
    return;
  }
  push(`/${route}`);
}

export function DashboardGate() {
  return <DashboardSession />;
}

function DashboardSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const quickAdd = useQuickAdd();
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
  return (
    <DashboardView
      refs={refs}
      timezone={WORKSPACE_TIMEZONE}
      refreshTick={0}
      onNavigate={(route) => openDashboardRoute(route, (path) => router.push(path))}
      onNavigateCompaniesWithFilter={() => router.push('/companies')}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
      onOpenQuickAdd={() => quickAdd?.openQuickAdd()}
    />
  );
}
