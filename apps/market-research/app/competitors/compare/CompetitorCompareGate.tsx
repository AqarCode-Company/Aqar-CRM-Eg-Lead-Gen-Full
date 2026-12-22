'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorCompareView } from '../../../features/competitors/CompetitorCompareView';
import { useDataRefresh } from '../DataRefresh';

export function CompetitorCompareGate() {
  const { authReady, user } = useAuth();
  const { refreshTick } = useDataRefresh();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CompetitorCompareView refreshTick={refreshTick} />;
}
