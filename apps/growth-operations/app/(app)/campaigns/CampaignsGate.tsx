'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { LoadingState } from '@aqar/ui/primitives';
import { CampaignsView } from '../../../features/campaigns/CampaignsView';

/** The legacy shell renders /campaigns after sign-in; the gate keeps that contract. */
export function CampaignsGate() {
  return (
    <CampaignsSession />
  );
}

function CampaignsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <CampaignsView />;
}
