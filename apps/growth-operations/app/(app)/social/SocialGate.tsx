'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { LoadingState } from '@aqar/ui/primitives';
import { SocialView } from '../../../features/social/SocialView';

/** The legacy shell renders /social after sign-in; the gate keeps that contract. */
export function SocialGate() {
  return (
    <SocialSession />
  );
}

function SocialSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <SocialView />;
}
