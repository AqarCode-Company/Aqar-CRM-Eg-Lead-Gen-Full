'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorDetailView } from '../../../features/competitors/CompetitorDetailView';
import { useDataRefresh } from '../DataRefresh';

/**
 * The legacy shell renders nothing data-backed until the session is ready, and the
 * sign-in screen instead of a business route when signed out. Back returns to the
 * directory, as the legacy `/competitors` state does.
 */
export function CompetitorDetailGate({ competitorId }: { competitorId: string }) {
  const { authReady, user } = useAuth();
  const { refreshTick } = useDataRefresh();
  const router = useRouter();
  if (!authReady) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  return (
    <CompetitorDetailView
      competitorId={competitorId}
      refreshTick={refreshTick}
      onBack={() => router.push('/competitors')}
    />
  );
}
