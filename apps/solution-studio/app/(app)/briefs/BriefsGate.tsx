'use client';
import { useCallback, useEffect, useState } from 'react';
import { redirect } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { BriefsView } from '../../../features/briefs/BriefsView';
import {
  addRequirement,
  addRisk,
  fetchBrief,
  fetchBriefs,
  saveBrief,
  type BriefDetail,
  type SolutionBrief,
} from '../../../features/briefs/briefService';

/**
 * Session, then the briefs, then the screen.
 *
 * Every write goes through the API and is followed by a re-read rather than a local mutation: what
 * the screen shows is what the database holds, which is the only way the next reader - and the
 * journey test - can trust it.
 */
export function BriefsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const [briefs, setBriefs] = useState<SolutionBrief[] | null>(null);
  const [detail, setDetail] = useState<BriefDetail | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      setBriefs(null);
      setDetail(null);
      setFailure(null);
      return;
    }
    let cancelled = false;
    setFailure(null);
    void fetchBriefs()
      .then((next) => {
        if (!cancelled) setBriefs(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  const open = useCallback(async (id: string) => {
    setDetail(await fetchBrief(id));
  }, []);

  const gate = resolveSessionGate({ authReady, user, authConfigured });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state === 'unconfigured') {
    return (
      <main className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </main>
    );
  }
  if (gate.state === 'signed-out') redirect('/login');
  if (failure) {
    return (
      <main className="crm-foundation">
        <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
      </main>
    );
  }
  if (!briefs) return <LoadingState rows={6} />;

  return (
    <BriefsView
      briefs={briefs}
      detail={detail}
      locale={locale}
      onOpenBrief={(id) => {
        void open(id).catch(setFailure);
      }}
      onCreateBrief={(input) => {
        void saveBrief(input)
          .then(async (brief) => {
            setReload((count) => count + 1);
            await open(brief.id);
          })
          .catch(setFailure);
      }}
      onAddRequirement={(input) => {
        if (!detail) return;
        void addRequirement({ ...input, briefId: detail.brief.id })
          .then(() => open(detail.brief.id))
          .catch(setFailure);
      }}
      onAddRisk={(input) => {
        if (!detail) return;
        void addRisk({ ...input, briefId: detail.brief.id })
          .then(() => open(detail.brief.id))
          .catch(setFailure);
      }}
    />
  );
}
