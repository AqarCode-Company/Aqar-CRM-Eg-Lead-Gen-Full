'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { ContactsView } from '../../../features/contacts/ContactsView';
import { useQuickAdd } from '../../quick-add';

/**
 * Nothing data-backed before the session is ready, and the sign-in screen instead of a business
 * route when signed out.
 * A contact's company opens its own record.
 */
export function ContactsGate() {
  return <ContactsSession />;
}

function ContactsSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  return (
    <ContactsView
      refreshTick={quickAdd?.dataVersion ?? 0}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
