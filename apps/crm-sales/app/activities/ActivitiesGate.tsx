'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { ActivitiesView } from '../../features/activities/ActivitiesView';

/**
 * The legacy shell renders /activities after sign-in and opens the company detail
 * when an activity's company is selected. The company route arrives in a later
 * slice; the navigation target is already the canonical URL. The workspace
 * timezone default matches the pricing editor until tenant context is wired.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

export function ActivitiesGate({ mode }: { mode: 'activities' | 'follow-ups' }) {
  return <ActivitiesSession mode={mode} />;
}

function ActivitiesSession({ mode }: { mode: 'activities' | 'follow-ups' }) {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const [refreshTick, setRefreshTick] = useState(0);
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return (
    <ActivitiesView
      mode={mode}
      timezone={WORKSPACE_TIMEZONE}
      refreshTick={refreshTick}
      onDataChanged={() => setRefreshTick((current) => current + 1)}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
