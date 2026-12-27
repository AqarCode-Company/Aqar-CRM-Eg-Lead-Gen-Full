'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import type { ReferenceDataBundle } from '../../../features/crm/types';
import { OpportunitiesView } from '../../../features/opportunities/OpportunitiesView';
import { useQuickAdd } from '../../quick-add';

/**
 * The legacy shell loads the workspace reference data before rendering the
 * opportunities board, and renders the board only after sign-in. This gate
 * keeps that order: session, reference data, then the view.
 */
export function OpportunitiesGate() {
  return <OpportunitiesSession />;
}

function OpportunitiesSession() {
  const { authReady, user } = useAuth();
  const { locale } = useI18n();
  const router = useRouter();
  const quickAdd = useQuickAdd();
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
        if (!cancelled) setError(formatAppError(err, locale));
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload, locale]);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!refs) return <LoadingState rows={6} />;
  return (
    <OpportunitiesView
      refs={refs}
      refreshTick={refreshTick + (quickAdd?.dataVersion ?? 0)}
      onDataChanged={() => setRefreshTick((current) => current + 1)}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
