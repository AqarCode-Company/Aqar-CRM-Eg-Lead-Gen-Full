'use client';
import { useEffect, useState } from 'react';
import { collection, doc, getDoc, type DbHandle } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../features/websites/WebsitePricing';

/**
 * The legacy shell passes the workspace timezone into the pricing editor, so
 * pricing history renders in the workspace's own calendar. The record is read
 * from the workspaces collection the server scopes to the caller; the
 * documented workspace default is used only when the record has no timezone.
 */
const DEFAULT_TIMEZONE = 'Africa/Cairo';
const db: DbHandle = { kind: 'postgres-api' };

/**
 * The legacy shell renders /websites/pricing after sign-in; access is further
 * restricted server-side to website pricing admins (the view shows the denied state).
 */
export function WebsitesPricingGate() {
  const { authReady, user } = useAuth();
  const [timezone, setTimezone] = useState<string | null>(null);

  useEffect(() => {
    // A different account must never render with the previous user's timezone:
    // clear first so the loading state shows until this read resolves.
    setTimezone(null);
    if (!user) return;
    let cancelled = false;
    void getDoc(doc(db, 'workspaces', user.uid))
      .then((snap) => {
        if (cancelled) return;
        const value = snap.exists() ? snap.data()?.timezone : null;
        setTimezone(typeof value === 'string' && value ? value : DEFAULT_TIMEZONE);
      })
      .catch(() => {
        if (!cancelled) setTimezone(DEFAULT_TIMEZONE);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  if (!timezone) return <LoadingState rows={6} />;
  return <WebsitePricing timezone={timezone} />;
}
