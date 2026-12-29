'use client';

import { useState } from 'react';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { CollectionEntry, CollectionSummary, Proposal, ProposalClient } from './proposalService';

export function ProposalCollections({ proposal, client, ar }: { proposal: Proposal; client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<CollectionSummary | null>(proposal.collection ?? null);
  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  const [kind, setKind] = useState<'collection' | 'refund'>(proposal.status === 'superseded' ? 'refund' : 'collection');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = (piasters: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG', { minimumFractionDigits: 2 }).format(piasters / 100)} EGP`;

  const reload = async () => {
    const current = await client.get(proposal.id);
    setSummary(current.collection ?? null);
    setEntries(current.collectionEntries ?? []);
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
      const updated = await client.recordCollection({ proposalId: proposal.id, kind, amount: amount.trim(), reference: reference.trim() });
      setSummary(updated);
      setAmount('');
      setReference('');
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
          {entries.map((entry) => (
            <p key={entry.id}><bdi>{entry.reference}</bdi> · {entry.kind === 'collection' ? (ar ? 'تحصيل' : 'Collection') : (ar ? 'استرداد' : 'Refund')} · {money(entry.amountPiasters)}</p>
          ))}
          <FormGrid>
            <FormField label={ar ? 'النوع' : 'Entry type'}>
              <Select value={kind} onValueChange={(next) => setKind(next === 'refund' ? 'refund' : 'collection')}>
                {proposal.status === 'accepted' && <option value="collection">{ar ? 'تحصيل' : 'Collection'}</option>}
                <option value="refund">{ar ? 'استرداد' : 'Refund'}</option>
              </Select>
            </FormField>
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
