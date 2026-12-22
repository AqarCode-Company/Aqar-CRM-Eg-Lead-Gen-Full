'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorsOverviewView } from '../../../features/competitors/CompetitorsOverviewView';
import { useDataRefresh } from '../DataRefresh';

/**
 * The legacy shell renders nothing data-backed until the session is ready, and the
 * sign-in screen instead of a business route when signed out. Opening a recent
 * competitor navigates to its detail URL, as the legacy state does.
 */
export function CompetitorsOverviewGate() {
  const { authReady, user } = useAuth();
  const { refreshTick } = useDataRefresh();
  const router = useRouter();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return (
    <CompetitorsOverviewView
      refreshTick={refreshTick}
      onOpenCompetitor={(competitorId) => router.push(`/competitors/${encodeURIComponent(competitorId)}`)}
    />
  );
}
