'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitesLanding } from '../../features/websites/WebsitesLanding';

export function WebsitesGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <main className="mx-auto max-w-7xl p-4 md:p-6"><WebsitesLanding /></main>;
}
