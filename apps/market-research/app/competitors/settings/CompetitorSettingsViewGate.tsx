'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorSettingsView } from '../../../features/competitors/CompetitorSettingsView';
import { useDataRefresh } from '../DataRefresh';

export function CompetitorSettingsViewGate() {
  const { authReady, user } = useAuth();
  const { refreshTick } = useDataRefresh();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CompetitorSettingsView refreshTick={refreshTick} />;
}
