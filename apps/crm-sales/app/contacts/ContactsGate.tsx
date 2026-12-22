'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { ContactsView } from '../../features/contacts/ContactsView';

/**
 * The legacy shell renders /contacts after sign-in and opens the company detail
 * when a contact's company is selected. The company route arrives in a later
 * slice; the navigation target is already the canonical URL.
 */
export function ContactsGate() {
  return (
    <Providers>
      <ContactsSession />
    </Providers>
  );
}

function ContactsSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return (
    <ContactsView
      refreshTick={0}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
