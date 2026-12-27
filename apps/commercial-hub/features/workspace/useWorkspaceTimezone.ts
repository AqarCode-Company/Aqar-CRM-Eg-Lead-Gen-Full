'use client';
import { useEffect, useState } from 'react';
import { doc, getDoc, type DbHandle } from '@aqar/api-client';

const db: DbHandle = { kind: 'postgres-api' };

/** The documented workspace default, used only when the record has no usable timezone. */
export const DEFAULT_WORKSPACE_TIMEZONE = 'Africa/Cairo';

/** A stored zone Intl does not know would throw in the middle of a screen, so it counts as missing. */
function usableTimezone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_WORKSPACE_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(0);
    return value;
  } catch {
    return DEFAULT_WORKSPACE_TIMEZONE;
  }
}

/**
 * The signed-in workspace's timezone, or null while it is being read.
 *
 * The record comes from the workspaces collection, which the server scopes to the caller. The value
 * is stored with the account it belongs to and matched during render, so the first render after an
 * account change reports null instead of the previous account's timezone.
 */
export function useWorkspaceTimezone(uid: string | undefined): string | null {
  const [resolved, setResolved] = useState<{ uid: string; timezone: string } | null>(null);

  useEffect(() => {
    if (!uid) {
      setResolved(null);
      return;
    }
    let cancelled = false;
    void getDoc(doc(db, 'workspaces', uid))
      .then((snap) => {
        if (!cancelled) {
          setResolved({ uid, timezone: usableTimezone(snap.exists() ? snap.data()?.timezone : null) });
        }
      })
      .catch(() => {
        if (!cancelled) setResolved({ uid, timezone: DEFAULT_WORKSPACE_TIMEZONE });
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  return resolved && resolved.uid === uid ? resolved.timezone : null;
}
