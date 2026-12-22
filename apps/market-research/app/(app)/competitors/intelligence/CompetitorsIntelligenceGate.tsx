'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { MarketIntelligenceView } from '../../../../features/competitors/MarketIntelligenceView';

/**
 * The legacy shell renders the market-intelligence tab inside /competitors after sign-in.
 * This route keeps the same rule: nothing data-backed before the session is ready, and the
 * sign-in screen instead of a business route when signed out.
 */
export function CompetitorsIntelligenceGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <MarketIntelligenceView refreshTick={0} />;
}
