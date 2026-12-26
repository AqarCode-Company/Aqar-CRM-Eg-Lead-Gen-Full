'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { ActivitiesView } from '../../../features/activities/ActivitiesView';
import { useWorkspaceTimezone } from '../../../features/crm/useWorkspaceTimezone';
import { useQuickAdd } from '../../quick-add';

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
  const quickAdd = useQuickAdd();
  const [refreshTick, setRefreshTick] = useState(0);
  const { timezone, error: timezoneError, retry } = useWorkspaceTimezone(user?.uid);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (timezoneError) {
    return <ErrorState message={timezoneError} onRetry={retry} />;
  }
  if (!timezone) return <LoadingState rows={6} />;
  return (
    <ActivitiesView
      mode={mode}
      timezone={timezone}
      refreshTick={refreshTick + (quickAdd?.dataVersion ?? 0)}
      onDataChanged={() => {
        setRefreshTick((current) => current + 1);
        window.dispatchEvent(new Event('aqar:reminders-invalidated'));
      }}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
