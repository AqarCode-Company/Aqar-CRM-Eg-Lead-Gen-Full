'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@aqar/i18n';
import { Card, CardContent, CardHeader, CardTitle, StatusText } from '@aqar/ui/primitives';
import { formatNumber } from '@aqar/ui/formatting';
import { PageHeader } from '@aqar/ui/layout';
import { proposalClient, type Proposal } from '../proposals/proposalService';

/**
 * The Commercial Hub's front page, behind the session gate.
 *
 * It reads the workspace's proposals from the API rather than describing the app, so the first thing
 * a reader sees is the work: what has been issued, what is waiting on a decision, and what it is
 * worth. The price list and the websites kit are one click away, and the screens behind those links
 * are the real ones.
 *
 * It is a view, not a route: the route's gate decides whether anyone gets here at all.
 */
export function CommercialHomeView() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    proposalClient.list({ limit: 5 })
      .then((page) => { if (live) setProposals(page.proposals); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  const open = (proposals ?? []).filter((proposal) => proposal.status === 'issued' || proposal.status === 'draft');
  const accepted = (proposals ?? []).filter((proposal) => proposal.status === 'accepted');
  const total = accepted.reduce((sum, proposal) => sum + proposal.total, 0);

  return (
    <div className="section-stack">
      <PageHeader title={ar ? 'التجاري' : 'Commercial'} description={ar
        ? 'الباقات والأسعار المنشورة، وعروض السعر اللي اتبعتت للعملاء.'
        : 'The published catalogue and prices, and the proposals clients were sent.'} />

      <div className="crm-grid-2">
        <Card className="card-anatomy">
          <CardHeader><CardTitle>{ar ? 'عروض محتاجة إجراء' : 'Proposals needing action'}</CardTitle></CardHeader>
          <CardContent className="card-rows">
            {failed ? <StatusText tone="error">{ar ? 'مش قادر أقرأ العروض.' : 'Proposals could not be read.'}</StatusText>
              : proposals === null ? <p className="text-sm text-[var(--muted-foreground)]">{ar ? 'جاري التحميل' : 'Loading'}</p>
              : open.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">{ar ? 'مفيش عروض مفتوحة.' : 'No open proposals.'}</p>
              : open.map((proposal) => (
                <div key={proposal.id} className="flex items-center justify-between gap-[var(--space-3)] text-sm">
                  <span>{proposal.clientName}</span>
                  <span className="font-mono-tech tabular-nums">{formatNumber(proposal.total)} {proposal.currency}</span>
                </div>
              ))}
            <Link className="text-sm text-[var(--accent-text)]" href="/proposals">{ar ? 'افتح العروض' : 'Open proposals'}</Link>
          </CardContent>
        </Card>

        <Card className="card-anatomy">
          <CardHeader><CardTitle>{ar ? 'المقبول' : 'Accepted'}</CardTitle></CardHeader>
          <CardContent className="card-rows">
            <div className="text-sm">{ar ? 'عدد العروض المقبولة' : 'Accepted proposals'}: <span className="font-mono-tech tabular-nums">{accepted.length}</span></div>
            <div className="text-sm">{ar ? 'القيمة' : 'Value'}: <span className="font-mono-tech tabular-nums">{formatNumber(total)} EGP</span></div>
            <Link className="text-sm text-[var(--accent-text)]" href="/websites">{ar ? 'باقات الموقع وكيت التسليم' : 'Website tiers and the delivery kit'}</Link>
            <Link className="text-sm text-[var(--accent-text)]" href="/websites/pricing">{ar ? 'أسعار الموقع المنشورة' : 'Published website pricing'}</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
