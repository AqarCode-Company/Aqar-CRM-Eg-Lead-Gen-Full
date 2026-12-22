'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { ChannelSyncView } from '../../features/channels/ChannelSyncView';

/** The legacy shell renders the channels route after sign-in; the gate keeps that contract. */
export function ChannelsGate() {
  return (
    <Providers>
      <ChannelsSession />
    </Providers>
  );
}

function ChannelsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <ChannelSyncView timezone="Africa/Cairo" />;
}
