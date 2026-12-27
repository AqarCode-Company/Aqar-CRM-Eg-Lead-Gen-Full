'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { Button, LoadingState, StatusText } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ProposalSheet } from '../websites/ProposalSheet';
import { snapshotFromProposal } from '../websites/proposalSnapshot';
import { useWorkspaceTimezone } from '../workspace/useWorkspaceTimezone';
import { proposalClient, type Proposal } from './proposalService';

/**
 * The issued proposal, as the client holds it.
 *
 * This route exists because the only document anyone could open was the live view: the builder's
 * sheet re-resolves the tier from the kit and the price list, so the same reference printed
 * different figures the next day. Everything this screen prints comes off the stored row, the
 * reference and issue date the database wrote, the quote jsonb the client saw, and the tax line
 * 0043 snapshotted at issue. It reads no catalogue and no price list, and where the row carries no
 * value it says so instead of reaching for one.
 */
export function IssuedPrintView({ proposalId, load }: { proposalId: string; load?: (id: string) => Promise<Proposal> }) {
  const { authReady, user } = useAuth();
  const { locale } = useI18n();
  const timeZone = useWorkspaceTimezone(user?.uid);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady || !user) return;
    let live = true;
    setLoading(true);
    setError(null);
    const read = load ?? proposalClient.get;
    void read(proposalId)
      .then((row) => {
        if (live) setProposal(row);
      })
      .catch((err: unknown) => {
        // The owner's language, never the provider's own sentence: err.message can be a JSON payload
        // or an English database string, and a screen does not put that on the glass.
        if (live) setError(formatAppError(err, locale === 'ar' ? 'ar' : 'en'));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [authReady, user, proposalId, load, locale]);

  if (!authReady || loading) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  if (error) return <StatusText tone="error">{error}</StatusText>;
  if (!proposal) return <StatusText tone="neutral">{locale === 'ar' ? 'مفيش عرض بالرقم ده.' : 'No such proposal.'}</StatusText>;

  // A draft has no reference and no issue date, so there is no issued document to print. Saying so
  // is the honest answer; printing the live figures under a heading that reads "issued" is not.
  if (!proposal.reference || !proposal.issuedAt) {
    return (
      <div className="crm-stack">
        <StatusText tone="neutral">
          {locale === 'ar'
            ? 'العرض ده لسه ما صدرش، فمفيش نسخة عميل تتطبع. أصدره الأول، والرقم والأسعار بيتسجلوا وقتها.'
            : 'This proposal has not been issued, so there is no client document to reprint. Issue it first; the reference and the figures are stored at that moment.'}
        </StatusText>
      </div>
    );
  }

  if (!timeZone) return <LoadingState rows={4} />;

  return (
    <div className="crm-stack flex w-full justify-center p-[var(--space-6)]">
      <div className="flex items-center justify-between gap-[var(--space-3)] print:hidden">
        <span className="text-sm text-[var(--muted-foreground)]">{proposal.reference}</span>
        <Button size="sm" variant="secondary" onClick={() => window.print()}>
          {proposal.language === 'ar' ? 'طباعة' : 'Print'}
        </Button>
      </div>
      <ProposalSheet snapshot={snapshotFromProposal(proposal, timeZone)} />
    </div>
  );
}
