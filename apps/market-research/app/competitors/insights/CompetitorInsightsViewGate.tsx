'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorInsightsView } from '../../../features/competitors/CompetitorInsightsView';
import { useDataRefresh } from '../DataRefresh';

export function CompetitorInsightsViewGate() {
  const { authReady, user } = useAuth();
  const { refreshTick } = useDataRefresh();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CompetitorInsightsView refreshTick={refreshTick} />;
}
