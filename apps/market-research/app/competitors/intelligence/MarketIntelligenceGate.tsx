'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { MarketIntelligenceView } from '../../../features/competitors/MarketIntelligenceView';
import { useDataRefresh } from '../DataRefresh';

export function MarketIntelligenceGate() {
  const { authReady, user } = useAuth();
  const { refreshTick, notifyDataChanged } = useDataRefresh();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <MarketIntelligenceView refreshTick={refreshTick} onDataChanged={notifyDataChanged} />;
}
