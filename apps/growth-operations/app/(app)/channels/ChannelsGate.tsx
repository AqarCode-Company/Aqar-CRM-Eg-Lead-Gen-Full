'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';
import { ChannelSyncView } from '../../../features/channels/ChannelSyncView';

/** The legacy shell renders the channels route after sign-in; the gate keeps that contract. */
export function ChannelsGate() {
  return (
    <ChannelsSession />
  );
}

function ChannelsSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <ChannelSyncView timezone={timezone} />;
}
