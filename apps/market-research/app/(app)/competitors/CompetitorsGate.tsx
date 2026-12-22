'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorsView } from '../../../features/competitors/CompetitorsView';
import { useDataRefresh } from './DataRefresh';

/**
 * The legacy shell renders nothing data-backed until the session is ready, and the
 * sign-in screen instead of a business route when signed out. This gate keeps the
 * same contract for the migrated directory route. Opening a competitor navigates to
 * its detail URL, as the legacy `/competitors/:id` state does.
 */
export function CompetitorsGate() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const { refreshTick } = useDataRefresh();
  if (!authReady) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  return (
    <CompetitorsView
      refreshTick={refreshTick}
      onOpenCompetitor={(competitorId) => router.push(`/competitors/${encodeURIComponent(competitorId)}`)}
    />
  );
}
