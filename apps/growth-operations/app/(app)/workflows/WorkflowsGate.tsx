'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';
import { WorkflowsView } from '../../../features/workflows/WorkflowsView';

/**
 * The same session contract as every other screen in this app: nothing data-backed before the
 * session is ready, and the sign-in route instead of a business screen when signed out.
 */
export function WorkflowsGate() {
  return <WorkflowsSession />;
}

function WorkflowsSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={5} />;
  if (gate.state !== 'ready') redirect('/sign-in');
  return <WorkflowsView timezone={timezone} />;
}
