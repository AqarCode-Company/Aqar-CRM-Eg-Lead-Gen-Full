'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { ActivitiesView } from '../../../features/activities/ActivitiesView';
import { fetchWorkspaceTimezone } from '../../../features/crm/workspaceService';

/**
 * The legacy shell renders /activities after sign-in and opens the company detail
 * when an activity's company is selected. Workspace preferences are read through
 * the authenticated API client; Cairo is only the missing/invalid preference fallback.
 */
export function ActivitiesGate({ mode }: { mode: 'activities' | 'follow-ups' }) {
  return <ActivitiesSession mode={mode} />;
}

function ActivitiesSession({ mode }: { mode: 'activities' | 'follow-ups' }) {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const [refreshTick, setRefreshTick] = useState(0);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [timezoneError, setTimezoneError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      setTimezone(null);
      setTimezoneError(null);
      return;
    }
    let cancelled = false;
    setTimezone(null);
    setTimezoneError(null);
    void fetchWorkspaceTimezone(user.uid)
      .then((value) => {
        if (!cancelled) setTimezone(value);
      })
      .catch((error) => {
        if (!cancelled) setTimezoneError(formatAppError(error, 'ar'));
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, reload]);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (timezoneError) {
    return <ErrorState message={timezoneError} onRetry={() => setReload((current) => current + 1)} />;
  }
  if (!timezone) return <LoadingState rows={6} />;
  return (
    <ActivitiesView
      mode={mode}
      timezone={timezone}
      refreshTick={refreshTick}
      onDataChanged={() => {
        setRefreshTick((current) => current + 1);
        window.dispatchEvent(new Event('aqar:reminders-invalidated'));
      }}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
