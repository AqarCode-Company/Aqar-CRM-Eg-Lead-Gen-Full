'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { useOptionalI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../features/crm/crmService';
import type { ReferenceDataBundle } from '../features/crm/types';
import { useWorkspaceTimezone } from '../features/crm/useWorkspaceTimezone';
import { DashboardView } from '../features/dashboard/DashboardView';
import { openDashboardRoute } from './dashboard-route';
import { useQuickAdd } from './quick-add';

/**
 * The legacy shell serves the dashboard at / and loads the workspace reference
 * data before rendering it. This gate keeps that order: session, reference
 * data, then the view. Navigation targets are the canonical legacy URLs; the
 * companies route arrives in a later slice, and the dashboard's filter
 * arguments will deep-link there once it does.
 */
export function DashboardGate() {
  return <DashboardSession />;
}

function DashboardSession() {
  const { authReady, user } = useAuth();
  const { locale } = useOptionalI18n();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const [error, setError] = useState<unknown>(null);
  const workspaceTimezone = useWorkspaceTimezone(user?.uid);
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
    <DashboardView
      refs={refs}
      timezone={workspaceTimezone.timezone}
      refreshTick={quickAdd?.dataVersion ?? 0}
      onNavigate={(route) =>
        openDashboardRoute(route, {
          push: (path) => router.push(path),
          openExternal: (url) => window.location.assign(url),
        })
      }
      onNavigateCompaniesWithFilter={() => router.push('/companies')}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
      onOpenQuickAdd={() => quickAdd?.openQuickAdd()}
    />
  );
}
