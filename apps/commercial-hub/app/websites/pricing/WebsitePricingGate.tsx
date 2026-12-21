'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { collection, doc, getDoc, type DbHandle } from '@aqar/api-client';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../features/websites/WebsitePricing';

const db: DbHandle = { kind: 'postgres-api' };

export function WebsitePricingGate() {
  const { authReady, user } = useAuth();
  const [timezone, setTimezone] = useState('Africa/Cairo');
  useEffect(() => {
    if (!user) return;
    let current = true;
    void getDoc(doc(collection(db, 'workspaces'), user.uid)).then((row) => {
      const value = row.data()?.timezone;
      if (current && typeof value === 'string' && value) setTimezone(value);
    }).catch(() => {});
    return () => { current = false; };
  }, [user]);
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <main className="mx-auto max-w-7xl p-4 md:p-6"><WebsitePricing timezone={timezone} /></main>;
}
