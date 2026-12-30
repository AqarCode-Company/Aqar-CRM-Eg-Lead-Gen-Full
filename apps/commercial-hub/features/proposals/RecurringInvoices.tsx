'use client';
import { useState } from 'react';
import { Alert, Stack } from '@aqar/ui/layout';
import { Button, FormField, Input } from '@aqar/ui/primitives';
import { SectionCard, SummaryLine } from '@aqar/ui/workspace';
import type { RecurringInvoice, RecurringTerms } from '@aqar/contracts/contract-recurring';
import type { ProposalClient } from './proposalService';

const money = (value: number) => `${(value / 100).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;

function InvoiceEntry({ invoice, save, ar }: { invoice: RecurringInvoice; ar: boolean;
  save: (kind: 'collection' | 'refund', amount: string, reference: string) => Promise<boolean> }) {
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const submit = async (kind: 'collection' | 'refund') => {
    if (await save(kind, amount, reference)) { setAmount(''); setReference(''); }
  };
  return <Stack space="tight">
    <FormField label={ar ? 'المبلغ بالجنيه' : 'Amount in EGP'}><Input value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></FormField>
    <FormField label={ar ? 'مرجع العملية المؤكدة' : 'Confirmed transaction reference'}><Input value={reference} maxLength={120} onChange={e => setReference(e.target.value)} /></FormField>
    <Button disabled={!amount || !reference.trim() || invoice.netPiasters >= invoice.amountPiasters} onClick={() => void submit('collection')}>{ar ? 'تسجيل تحصيل' : 'Record collection'}</Button>
    <Button variant="secondary" disabled={!amount || !reference.trim() || invoice.netPiasters <= 0} onClick={() => void submit('refund')}>{ar ? 'تسجيل رد' : 'Record refund'}</Button>
  </Stack>;
}

export function RecurringInvoicesPanel({ proposalId, terms, invoices, client, ar, onChange }: {
  proposalId: string; terms: RecurringTerms | null; invoices: RecurringInvoice[]; client: ProposalClient; ar: boolean;
  onChange: (rows: RecurringInvoice[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!client.recurringInvoice || (!terms && !invoices.length)) return null;
  const write = async (entry: Parameters<NonNullable<ProposalClient['recurringInvoice']>>[0]) => {
    setBusy(true); setError(false);
    try { onChange(await client.recurringInvoice!(entry)); return true; }
    catch { setError(true); return false; } finally { setBusy(false); }
  };
  const nextIndex = terms ? invoices.filter(i => i.version === terms.version).length : 0;
  return <SectionCard title={ar ? 'فواتير الخدمات المتكررة' : 'Recurring service invoices'}>
    <Stack>
      <p>{ar ? 'إصدار الفترات الكاملة المستحقة فقط. التحصيل والرد تسجيل يدوي بعد التأكيد.' : 'Issue complete due periods only. Collections and refunds record externally confirmed transactions.'}</p>
      {terms && <Button disabled={busy} onClick={() => void write({ proposalId, operation: 'issue', version: terms.version, periodIndex: nextIndex })}>
        {ar ? 'إصدار الفترة التالية' : 'Issue next due period'}</Button>}
      {error && <Alert tone="error">{ar ? 'تعذر الإجراء. راجع الاستحقاق والرصيد ومرجع العملية.' : 'Action refused. Check the due period, balance and transaction reference.'}</Alert>}
      {invoices.map(invoice => <SectionCard key={invoice.id} title={`${invoice.periodStart} – ${invoice.periodEnd}`}>
        <SummaryLine label={ar ? 'قيمة الفاتورة' : 'Invoice amount'} value={money(invoice.amountPiasters)} />
        <SummaryLine label={ar ? 'صافي المحصل' : 'Net collected'} value={money(invoice.netPiasters)} />
        <p><bdi>{invoice.id}</bdi> · {invoice.description}</p>
        {invoice.entries.map(entry => <p key={entry.id}>{entry.kind === 'collection' ? ar ? 'تحصيل' : 'Collection' : ar ? 'رد' : 'Refund'} · {money(entry.amountPiasters)} · <bdi>{entry.reference}</bdi></p>)}
        <InvoiceEntry invoice={invoice} ar={ar} save={(kind, amount, reference) => busy ? Promise.resolve(false) : write({
          proposalId, operation: 'entry', invoiceId: invoice.id, kind, amount, reference,
        })} />
      </SectionCard>)}
    </Stack>
  </SectionCard>;
}
