'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { MarketIntelligenceView } from '../../../../features/competitors/MarketIntelligenceView';

export function MarketIntelligenceGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <MarketIntelligenceView refreshTick={0} />;
}
