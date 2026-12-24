'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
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
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state !== 'ready') {
    // Signed out goes to the sign-in route; the unconfigured state this app never reports
    // shows the loading state rather than a data route. `!== 'ready'` is what narrows the
    // union, so the code below can read the signed-in principal without a cast.
    if (gate.state === 'signed-out') redirect('/sign-in');
    return <LoadingState rows={6} />;
  }
  return <CampaignsView />;
}
