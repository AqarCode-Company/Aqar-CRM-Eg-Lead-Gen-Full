'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { CampaignsView } from '../../features/campaigns/CampaignsView';

/** The legacy shell renders /campaigns after sign-in; the gate keeps that contract. */
export function CampaignsGate() {
  return (
    <Providers>
      <CampaignsSession />
    </Providers>
  );
}

function CampaignsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CampaignsView />;
}
