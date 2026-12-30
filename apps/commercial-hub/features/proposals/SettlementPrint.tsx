'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import type { PartnerSettlement } from '@aqar/contracts/partner-settlement';
import { Button, LoadingState, StatusText } from '@aqar/ui/primitives';
import { SummaryLine } from '@aqar/ui/workspace';
import { useWorkspaceTimezone } from '../workspace/useWorkspaceTimezone';
import { proposalClient } from './proposalService';

export function SettlementPrint({ id }: { id: string }) {
  const { authReady, user } = useAuth();
  const { locale } = useI18n();
  const timeZone = useWorkspaceTimezone(user?.uid);
  const [result, setResult] = useState<{ uid: string; id: string; settlement: PartnerSettlement | null } | null>(null);
  useEffect(() => {
    if (!authReady || !user) return;
    let live = true;
    const uid = user.uid;
    proposalClient.settlements?.().then(
      (ledger) => { if (live) setResult({ uid, id, settlement: ledger.settlements.find((s) => s.id === id && s.status === 'paid') ?? null }); },
      () => { if (live) setResult({ uid, id, settlement: null }); },
    );
    return () => { live = false; };
  }, [authReady, user, id]);
  if (!authReady) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  if (!result || result.uid !== user.uid || result.id !== id || !timeZone) return <LoadingState rows={4} />;
  if (!result.settlement) return <StatusText tone="error">{locale === 'ar' ? 'تعذر تحميل الكشف.' : 'Statement unavailable.'}</StatusText>;
  const s = result.settlement, ar = locale === 'ar';
  const date = s.paidAt ? new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeZone }).format(new Date(s.paidAt)) : '—';
  const amount = new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(s.amountPiasters / 100);
  return <div className="crm-stack flex w-full justify-center p-[var(--space-6)]">
    <div className="print:hidden"><Button variant="secondary" onClick={() => window.print()}>{ar ? 'طباعة' : 'Print'}</Button></div>
    <article dir={ar ? 'rtl' : 'ltr'} lang={locale} className="w-full max-w-[var(--proposal-width)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-6)] text-[var(--foreground)]">
      <h1>{ar ? 'كشف تسوية عمولة' : 'Commission settlement statement'}</h1>
      <SummaryLine label={ar ? 'الشريك' : 'Partner'} value={<bdi>{s.partnerName}</bdi>} />
      <SummaryLine label={ar ? 'مرجع الطلب' : 'Request reference'} value={<bdi>{s.requestReference}</bdi>} />
      <SummaryLine label={ar ? 'مرجع الدفع' : 'Payment reference'} value={<bdi>{s.paymentReference}</bdi>} />
      <SummaryLine label={ar ? 'تاريخ الدفع' : 'Payment date'} value={date} />
      <SummaryLine total label={ar ? 'المبلغ المسجل' : 'Recorded amount'} value={`${amount} EGP`} />
    </article>
  </div>;
}
