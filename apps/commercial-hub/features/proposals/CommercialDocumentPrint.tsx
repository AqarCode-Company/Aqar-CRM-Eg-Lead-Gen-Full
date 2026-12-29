'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { Button, LoadingState, StatusText } from '@aqar/ui/primitives';
import { SummaryLine } from '@aqar/ui/workspace';
import { useWorkspaceTimezone } from '../workspace/useWorkspaceTimezone';
import { proposalClient, type CommercialDocument } from './proposalService';

export function CommercialDocumentPrint({ proposalId, documentId }: { proposalId: string; documentId: string }) {
  const { authReady, user } = useAuth();
  const { locale } = useI18n();
  const timeZone = useWorkspaceTimezone(user?.uid);
  const [document, setDocument] = useState<CommercialDocument | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!authReady || !user) return;
    let live = true;
    proposalClient.getDocument?.(proposalId, documentId).then(
      (row) => { if (live) setDocument(row); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [authReady, user, proposalId, documentId]);
  if (!authReady) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  if (failed) return <StatusText tone="error">{locale === 'ar' ? 'تعذر تحميل المستند.' : 'Could not load the document.'}</StatusText>;
  if (!document || !timeZone) return <LoadingState rows={4} />;
  const { snapshot, kind } = document;
  const ar = snapshot.language === 'ar';
  const title = kind === 'invoice' ? (ar ? 'فاتورة داخلية' : 'Internal invoice') :
    kind === 'receipt' ? (ar ? 'إيصال تحصيل داخلي' : 'Internal collection receipt') : (ar ? 'إيصال استرداد داخلي' : 'Internal refund receipt');
  const money = (amount: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} EGP`;
  const date = new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeZone }).format(new Date(document.issuedAt));
  return (
    <div className="crm-stack flex w-full justify-center p-[var(--space-6)]">
      <div className="print:hidden"><Button variant="secondary" onClick={() => window.print()}>{ar ? 'طباعة' : 'Print'}</Button></div>
      <article dir={ar ? 'rtl' : 'ltr'} lang={snapshot.language}
        className="proposal-paper w-full max-w-[var(--proposal-width)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-6)] text-[var(--foreground)]">
        <h1>{title}</h1>
        <SummaryLine label={ar ? 'رقم المستند' : 'Document number'} value={<bdi>{document.number}</bdi>} />
        <SummaryLine label={ar ? 'تاريخ الإصدار' : 'Issued'} value={date} />
        <SummaryLine label={ar ? 'العميل' : 'Client'} value={<bdi>{snapshot.clientName}</bdi>} />
        {snapshot.proposalReference && <SummaryLine label={ar ? 'مرجع العرض' : 'Proposal reference'} value={<bdi>{snapshot.proposalReference}</bdi>} />}
        {kind === 'invoice' && snapshot.lines.filter((line) => !['per_month', 'per_year', 'per_hour'].includes(line.unit ?? '')).map((line) => (
          <SummaryLine key={line.id} label={line.label} value={money(line.amount)} />
        ))}
        {kind === 'invoice' && snapshot.discountPiasters > 0 && <SummaryLine label={ar ? 'الخصم' : 'Discount'} value={money(snapshot.discountPiasters / 100)} />}
        {snapshot.transactionReference && <SummaryLine label={ar ? 'مرجع العملية' : 'Transaction reference'} value={<bdi>{snapshot.transactionReference}</bdi>} />}
        <SummaryLine total label={ar ? 'المبلغ دون الضريبة' : 'Amount excluding tax'} value={money(snapshot.amountPiasters / 100)} />
        <p>{ar ? 'مستند داخلي غير مقدم لمنظومة الفاتورة الإلكترونية.' : 'Internal document. Not submitted to an electronic invoicing system.'}</p>
      </article>
    </div>
  );
}
