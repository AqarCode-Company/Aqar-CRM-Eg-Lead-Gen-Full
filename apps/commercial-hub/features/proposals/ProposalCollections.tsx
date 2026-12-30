'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { CollectionEntry, CollectionSummary, CommercialDocument, Proposal, ProposalClient } from './proposalService';
import type { ProjectProfitability } from '@aqar/contracts/project-profitability';
import type { ProposalInstallment } from '@aqar/contracts/proposal-installments';
import { ProposalInstallments } from './ProposalInstallments';

export function ProposalCollections({ proposal, client, ar }: { proposal: Proposal; client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<CollectionSummary | null>(proposal.collection ?? null);
  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  const [installments, setInstallments] = useState<ProposalInstallment[]>(proposal.installments ?? []);
  const [loaded, setLoaded] = useState(false);
  const [documents, setDocuments] = useState<CommercialDocument[]>([]);
  const [profitability, setProfitability] = useState<ProjectProfitability | null>(null);
  const [kind, setKind] = useState<'collection' | 'refund'>(proposal.status === 'superseded' ? 'refund' : 'collection');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [position, setPosition] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = (piasters: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG', { minimumFractionDigits: 2 }).format(piasters / 100)} EGP`;

  const reload = async () => {
    const current = await client.get(proposal.id);
    setSummary(current.collection ?? null);
    setEntries(current.collectionEntries ?? []);
    setInstallments(current.installments ?? []);
    setLoaded(true);
    setDocuments(current.documents ?? []);
    setProfitability(current.profitability ?? null);
  };
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setBusy(true);
    setError(false);
    try { await reload(); } catch { setError(true); } finally { setBusy(false); }
  };
  const record = async () => {
    if (!client.recordCollection || !/^\d{1,10}(\.\d{1,2})?$/.test(amount.trim()) || !reference.trim()) {
      setError(true); return;
    }
    setBusy(true);
    setError(false);
    try {
      const updated = await client.recordCollection({ proposalId: proposal.id, kind, amount: amount.trim(), reference: reference.trim(),
        ...(invoiceId ? { invoiceId } : position ? { installmentPosition: Number(position) } : {}) });
      setSummary(updated);
      setAmount('');
      setReference('');
      await reload();
    } catch { setError(true); } finally { setBusy(false); }
  };
  const issueDocument = async (collectionEntryId?: string) => {
    if (!client.issueDocument) return;
    setBusy(true);
    setError(false);
    try {
      await client.issueDocument({ proposalId: proposal.id, ...(collectionEntryId ? { collectionEntryId } : {}) });
      await reload();
    } catch { setError(true); } finally { setBusy(false); }
  };
  if (!client.recordCollection || proposal.currency !== 'EGP' || !['accepted', 'superseded'].includes(proposal.status)) return null;
  return (
    <>
      <Button variant="secondary" onClick={toggle}>{ar ? 'سجل التحصيل' : 'Collection ledger'}</Button>
      {open && (
        <SectionCard title={ar ? 'التحصيل والاسترداد' : 'Collections and refunds'}>
          <p>{ar ? 'سجّل المبالغ المؤكدة خارج النظام بعد استبعاد الضريبة. التسجيل لا ينفذ تحويلًا ماليًا.' :
            'Record externally confirmed amounts excluding tax. Recording does not transfer money.'}</p>
          {summary && (
            <>
              <p>{ar ? 'صافي التحصيل' : 'Net collected'} {money(summary.netPiasters)}</p>
              <p>{ar ? 'المسترد' : 'Refunded'} {money(summary.refundedPiasters)}</p>
              {summary.commissionPiasters !== null && <p>{ar ? 'العمولة المحسوبة' : 'Calculated commission'} {money(summary.commissionPiasters)}</p>}
            </>
          )}
          {profitability && profitability.contributionPiasters !== null && <>
            {!!profitability.recurringCollectedPiasters && <p>{ar ? 'صافي تحصيل الخدمات المتكررة' : 'Net recurring collections'} {money(profitability.recurringCollectedPiasters)}</p>}
            <p>{ar ? 'تكاليف المشروع المسجلة' : 'Recorded project costs'} {money(profitability.costPiasters)}</p>
            <p>{ar ? 'المساهمة النقدية بعد التكلفة والعمولة' : 'Cash contribution after costs and commission'} {money(profitability.contributionPiasters)}</p>
            <p>{ar ? 'العمولة تخص العرض الأصلي فقط.' : 'Commission covers the original proposal only.'}</p>
          </>}
          {entries.map((entry) => (
            <p key={entry.id}><bdi>{entry.reference}</bdi> · {entry.kind === 'collection' ? (ar ? 'تحصيل' : 'Collection') : (ar ? 'استرداد' : 'Refund')} · {money(entry.amountPiasters)}
              {entry.allocations?.map((part) => <span key={part.position}> · {ar ? 'قسط' : 'Term'} {part.position} {money(part.amountPiasters)}</span>)}</p>
          ))}
          <ProposalInstallments proposal={proposal} client={client} terms={installments} ar={ar} onSaved={reload}
            canCreate={loaded && proposal.status === 'accepted' && !entries.some((entry) => !entry.invoiceId)} />
          {client.issueDocument && (
            <>
              {!documents.some((doc) => doc.kind === 'invoice' && !doc.changeRequestId) && (
                <Button variant="secondary" disabled={busy} onClick={() => void issueDocument()}>
                  {ar ? 'إصدار فاتورة داخلية' : 'Issue internal invoice'}
                </Button>
              )}
              {documents.map((doc) => (
                <Link key={doc.id} href={`/proposals/${encodeURIComponent(proposal.id)}/documents/${encodeURIComponent(doc.id)}/print`}>
                  {doc.changeRequestId ? (ar ? 'فاتورة تغيير داخلية' : 'Internal change invoice') : doc.kind === 'invoice' ? (ar ? 'فاتورة داخلية' : 'Internal invoice') :
                    doc.kind === 'receipt' ? (ar ? 'إيصال' : 'Receipt') : (ar ? 'إيصال استرداد' : 'Refund receipt')} · <bdi>{doc.number}</bdi>
                </Link>
              ))}
              {documents.some((doc) => doc.kind === 'invoice') && entries.filter((entry) =>
                !documents.some((doc) => doc.collectionEntryId === entry.id)).map((entry) => (
                <Button key={entry.id} variant="secondary" disabled={busy} onClick={() => void issueDocument(entry.id)}>
                  {ar ? 'إصدار إيصال' : 'Issue receipt'} · <bdi>{entry.reference}</bdi>
                </Button>
              ))}
              <p>{ar ? 'المستندات داخلية وغير مسجلة في منظومة الفاتورة الإلكترونية.' :
                'Documents are internal and are not submitted to an electronic invoicing system.'}</p>
            </>
          )}
          <FormGrid>
            {documents.some((doc) => doc.changeRequestId) && (
              <FormField label={ar ? 'الفاتورة' : 'Invoice'}>
                <Select value={invoiceId} onValueChange={setInvoiceId}>
                  <option value="">{ar ? 'الفاتورة الأصلية' : 'Original invoice'}</option>
                  {documents.filter((doc) => doc.changeRequestId).map((doc) => <option key={doc.id} value={doc.id}>{doc.number}</option>)}
                </Select>
              </FormField>
            )}
            <FormField label={ar ? 'النوع' : 'Entry type'}>
              <Select value={kind} onValueChange={(next) => setKind(next === 'refund' ? 'refund' : 'collection')}>
                {proposal.status === 'accepted' && <option value="collection">{ar ? 'تحصيل' : 'Collection'}</option>}
                <option value="refund">{ar ? 'استرداد' : 'Refund'}</option>
              </Select>
            </FormField>
            {!invoiceId && installments.length > 0 && <FormField label={ar ? 'تخصيص القسط' : 'Installment allocation'}>
              <Select value={position} onValueChange={setPosition}>
                <option value="">{ar ? 'تلقائي' : 'Automatic'}</option>
                {installments.map((term) => <option key={term.position} value={String(term.position)}>
                  {ar ? 'قسط' : 'Term'} {term.position} · {term.dueDate}
                </option>)}
              </Select>
            </FormField>}
            <FormField label={ar ? 'المبلغ بالجنيه' : 'Amount in EGP'}>
              <Input type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
            </FormField>
            <FormField label={ar ? 'مرجع العملية' : 'Transaction reference'}>
              <Input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} />
            </FormField>
          </FormGrid>
          <Button onClick={record} disabled={busy}>{ar ? 'تسجيل العملية المؤكدة' : 'Record confirmed entry'}</Button>
          {error && <Alert tone="error">{ar ? 'تعذر التسجيل أو التحميل. راجع المرجع والمبلغ والرصيد.' : 'Could not load or record. Check the reference, amount and balance.'}</Alert>}
        </SectionCard>
      )}
    </>
  );
}
