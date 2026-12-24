'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { redirect, useParams } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { SolutionDetailView, type BriefFields } from '../../../../features/solutions/SolutionDetailView';
import {
  addRequirement,
  addRisk,
  fetchSolution,
  removeRequirement,
  removeRisk,
  saveSolution,
  updateRequirement,
  updateRisk,
  type SolutionDetail,
} from '../../../../features/solutions/solutionService';

/**
 * One solution, on the workspace the session owns.
 *
 * Session, then the solution, then the screen. Every write goes through the API and is followed by
 * a re-read rather than a local mutation: what the screen shows is what the database holds, which is
 * what the journey test reads back out of PostgreSQL.
 *
 * Everything loaded here belongs to one identity. The state carries the uid it was read for and the
 * screen renders it only while that uid is still the signed-in one, so a switch to another account
 * cannot show the previous account's solution - or its requirements and risks - for even one frame,
 * and a write that was in flight when the session changed is not rendered into the new session.
 */
export function SolutionDetailGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? decodeURIComponent(params.id) : '';
  const uid = user?.uid ?? null;
  const [detail, setDetail] = useState<{ uid: string; data: SolutionDetail } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // The identity the screen is showing right now, readable from inside a promise that resolves
  // later. A ref rather than state, because the check has to see the current value immediately.
  const currentUid = useRef<string | null>(uid);
  currentUid.current = uid;

  useEffect(() => {
    // Drop the previous identity's solution when the identity changes.
    setDetail(null);
    setFailure(null);
    setWriteError(null);
    setSavedAt(null);
  }, [uid]);

  useEffect(() => {
    setFailure(null);
    if (!uid || !id) return;
    let cancelled = false;
    void fetchSolution(id)
      .then((next) => {
        if (!cancelled && currentUid.current === uid) setDetail({ uid, data: next });
      })
      .catch((error: unknown) => {
        if (!cancelled && currentUid.current === uid) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, id, reload]);

  const write = useCallback(
    (work: () => Promise<unknown>) => {
      if (!uid || !id) return;
      const forUid = uid;
      setBusy(true);
      setWriteError(null);
      void work()
        .then(() => fetchSolution(id))
        .then((next) => {
          if (currentUid.current !== forUid) return;
          setDetail({ uid: forUid, data: next });
          setSavedAt(formatClock(new Date(), locale));
        })
        .catch((error: unknown) => {
          if (currentUid.current !== forUid) return;
          // A refused write belongs beside the form that sent it, not over the whole screen: the
          // solution is still there, and the reader has to be able to correct what they typed.
          setWriteError(formatAppError(error, locale));
        })
        .finally(() => setBusy(false));
    },
    [uid, id, locale],
  );

  const gate = resolveSessionGate({ authReady, user, authConfigured });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state === 'unconfigured') {
    return (
      <section className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </section>
    );
  }
  if (gate.state === 'signed-out') redirect('/login');
  if (failure) {
    // A solution that is not in this workspace is a dead link, not a broken screen: say so and
    // offer the way back rather than a retry that can only fail again.
    if (isNotFound(failure)) {
      return (
        <section className="crm-foundation">
          <section className="crm-foundation-card">
            <h1 className="crm-foundation-title">{COPY[locale].notFound}</h1>
            <p className="crm-foundation-text">
              <Link className="crm-foundation-accent" href="/solutions">
                {COPY[locale].back}
              </Link>
            </p>
          </section>
        </section>
      );
    }
    return (
      <section className="crm-foundation">
        <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
      </section>
    );
  }
  const loaded = detail && detail.uid === uid ? detail.data : null;
  if (!loaded) return <LoadingState rows={6} />;

  return (
    <SolutionDetailView
      detail={loaded}
      locale={locale}
      busy={busy}
      savedAt={savedAt}
      writeError={writeError}
      onSaveBrief={(fields: BriefFields) => write(() => saveSolution({ id, ...fields }))}
      onMoveStatus={(status: string) => write(() => saveSolution({ id, status }))}
      onAddRequirement={(input) => write(() => addRequirement({ briefId: id, ...input }))}
      onUpdateRequirement={(input) => write(() => updateRequirement(input))}
      onDeleteRequirement={(requirementId) => write(() => removeRequirement(requirementId))}
      onAddRisk={(input) => write(() => addRisk({ briefId: id, ...input }))}
      onUpdateRisk={(input) => write(() => updateRisk(input))}
      onDeleteRisk={(riskId) => write(() => removeRisk(riskId))}
    />
  );
}

/** The client keeps the API's refusal status, which is how a dead link is told from a failure. */
function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 404;
}

/** Latin digits in both languages, so the same screen never shows two digit sets. */
function formatClock(at: Date, locale: 'ar' | 'en'): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeStyle: 'short' }).format(at);
}

const COPY = {
  en: { notFound: 'This solution is not in your workspace.', back: 'All solutions' },
  ar: { notFound: 'الحل ده مش موجود في مساحة العمل بتاعتك.', back: 'كل الحلول' },
} as const;
