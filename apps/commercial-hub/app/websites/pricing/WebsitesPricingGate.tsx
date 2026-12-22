'use client';
import { useEffect, useState } from 'react';
import { doc, getDoc } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../features/websites/WebsitePricing';

const db = { kind: 'postgres-api' } as const;
const DEFAULT_TIMEZONE = 'Africa/Cairo';

function workspaceTimezone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * The legacy shell renders /websites/pricing after sign-in; access is further
 * restricted server-side to website pricing admins (the view shows the denied state).
 */
export function WebsitesPricingGate() {
  const { authReady, user } = useAuth();
  const [loadedTimezone, setLoadedTimezone] = useState<{ uid: string; value: string } | null>(null);

  useEffect(() => {
    let current = true;
    if (!user) return () => { current = false; };
    void getDoc(doc(db, 'workspaces', user.uid))
      .then((workspace) => {
        if (current) setLoadedTimezone({ uid: user.uid, value: workspaceTimezone(workspace.get('timezone')) });
      })
      .catch(() => {
        if (current) setLoadedTimezone({ uid: user.uid, value: DEFAULT_TIMEZONE });
      });
    return () => { current = false; };
  }, [user?.uid]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  const timezone = loadedTimezone?.uid === user.uid ? loadedTimezone.value : DEFAULT_TIMEZONE;
  return <WebsitePricing timezone={timezone} />;
}
