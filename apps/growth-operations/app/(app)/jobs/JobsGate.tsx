'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { LoadingState } from '@aqar/ui/primitives';
import { JobsView } from '../../../features/jobs/JobsView';

/** The legacy shell renders /jobs after sign-in; the gate keeps that contract. */
export function JobsGate() {
  return (
    <JobsSession />
  );
}

function JobsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <JobsView />;
}
