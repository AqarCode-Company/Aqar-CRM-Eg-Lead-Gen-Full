'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorInsightsView } from '../../../../features/competitors/CompetitorInsightsView';

/**
 * The legacy shell renders the insights tab inside /competitors after sign-in.
 * This route keeps the same rule: nothing data-backed before the session is ready, and the
 * sign-in screen instead of a business route when signed out.
 */
export function CompetitorsInsightsGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CompetitorInsightsView refreshTick={0} />;
}
