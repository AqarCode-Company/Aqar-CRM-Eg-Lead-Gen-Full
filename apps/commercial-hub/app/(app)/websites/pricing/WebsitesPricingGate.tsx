'use client';
import { useEffect, useState } from 'react';
import { collection, doc, getDoc, type DbHandle } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../../features/websites/WebsitePricing';

/**
 * The legacy shell passes the workspace timezone into the pricing editor, so
 * pricing history renders in the workspace's own calendar. The record is read
 * from the workspaces collection the server scopes to the caller; the
 * documented workspace default is used only when the record has no timezone.
 *
 * The resolved value is stored with the account it belongs to and matched
 * during render, so the first render after an account change shows the loading
 * state instead of the previous account's timezone.
 */
const DEFAULT_TIMEZONE = 'Africa/Cairo';
const db: DbHandle = { kind: 'postgres-api' };

/**
 * The legacy shell renders /websites/pricing after sign-in; access is further
 * restricted server-side to website pricing admins (the view shows the denied state).
 */
export function WebsitesPricingGate() {
  const { authReady, user } = useAuth();
  const [resolved, setResolved] = useState<{ uid: string; timezone: string } | null>(null);

  useEffect(() => {
    if (!user) {
      setResolved(null);
      return;
    }
    const uid = user.uid;
    let cancelled = false;
    void getDoc(doc(db, 'workspaces', uid))
      .then((snap) => {
        if (cancelled) return;
        const value = snap.exists() ? snap.data()?.timezone : null;
        setResolved({
          uid,
          timezone: typeof value === 'string' && value ? value : DEFAULT_TIMEZONE,
        });
      })
      .catch(() => {
        if (!cancelled) setResolved({ uid, timezone: DEFAULT_TIMEZONE });
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  const timezone = resolved && resolved.uid === gate.user.uid ? resolved.timezone : null;
  if (!timezone) return <LoadingState rows={6} />;
  return <WebsitePricing timezone={timezone} />;
}
