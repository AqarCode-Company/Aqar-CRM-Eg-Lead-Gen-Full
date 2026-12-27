'use client';
import { useCallback, useEffect, useState } from 'react';
import { useOptionalI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { fetchWorkspaceTimezone } from './workspaceService';

interface WorkspaceTimezoneState {
  /** Null until the workspace preference has been read for the account that is signed in now. */
  timezone: string | null;
  error: string | null;
  retry: () => void;
}

/**
 * The signed-in workspace's timezone, for the gates that hand one to a view.
 *
 * The result is stored with the account it was read for and matched during render, so the first
 * render after an account change reports "not known yet" instead of the previous account's zone.
 */
export function useWorkspaceTimezone(uid: string | undefined): WorkspaceTimezoneState {
  const [result, setResult] = useState<{ uid: string; timezone: string | null; error: unknown } | null>(null);
  const { locale } = useOptionalI18n();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setResult(null);
    void fetchWorkspaceTimezone(uid)
      .then((timezone) => {
        if (!cancelled) setResult({ uid, timezone, error: null });
      })
      .catch((err) => {
        if (!cancelled) setResult({ uid, timezone: null, error: err });
      });
    return () => {
      cancelled = true;
    };
  }, [uid, attempt]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  const current = result && result.uid === uid ? result : null;
  return { timezone: current?.timezone ?? null, error: current?.error ? formatAppError(current.error, locale) : null, retry };
}
