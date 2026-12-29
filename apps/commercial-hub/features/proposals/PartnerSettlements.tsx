'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { PartnerSettlementLedger, SettlementCommand } from '@aqar/contracts/partner-settlement';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { ProposalClient } from './proposalService';

export function PartnerSettlements({ client, ar }: { client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [ledger, setLedger] = useState<PartnerSettlementLedger | null>(null);
  const [partner, setPartner] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const money = (n: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100)} EGP`;
  const reload = async () => { if (client.settlements) setLedger(await client.settlements()); };
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true); setBusy(true); setError(false);
    try { await reload(); } catch { setError(true); } finally { setBusy(false); }
  };
  const write = async (command: SettlementCommand) => {
    if (!client.writeSettlement) return;
    setBusy(true); setError(false);
    try {
      await client.writeSettlement(command);
      await reload();
      if (command.operation === 'request') { setAmount(''); setReference(''); }
      if (command.id && command.operation === 'pay') setPaymentRefs((old) => ({ ...old, [command.id!]: '' }));
    } catch { setError(true); } finally { setBusy(false); }
  };
  if (!client.settlements || !client.writeSettlement) return null;
  return <>
    <Button variant="secondary" onClick={() => void toggle()}>{ar ? 'تسويات الشركاء' : 'Partner settlements'}</Button>
    {open && <SectionCard title={ar ? 'تسويات عمولات الشركاء' : 'Partner commission settlements'}>
      <p>{ar ? 'الاعتماد يحجز العمولة. تسجيل الدفع يوثق تحويلًا مؤكدًا خارج النظام.' : 'Requests reserve commission. Payment records an externally confirmed transfer.'}</p>
      {ledger?.balances.map((balance) => <p key={balance.partnerId}><bdi>{balance.name}</bdi> ·
        {ar ? 'المكتسب' : 'Earned'} {money(balance.earnedPiasters)} · {ar ? 'المحجوز' : 'Reserved'} {money(balance.reservedPiasters)} ·
        {ar ? 'المدفوع' : 'Paid'} {money(balance.paidPiasters)} · {ar ? 'المتاح' : 'Available'} {money(balance.availablePiasters)}
        {balance.availablePiasters < 0 && <strong> · {ar ? 'رصيد يحتاج تسوية' : 'Balance requires reconciliation'}</strong>}</p>)}
      {ledger && <>
        <FormGrid>
          <FormField label={ar ? 'الشريك' : 'Partner'}><Select value={partner} onValueChange={setPartner}>
            <option value="">{ar ? 'اختر شريكًا' : 'Select partner'}</option>
            {ledger.balances.map((b) => <option key={b.partnerId} value={b.partnerId}>{b.name}</option>)}
          </Select></FormField>
          <FormField label={ar ? 'المبلغ بالجنيه' : 'Amount in EGP'}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
          <FormField label={ar ? 'مرجع الطلب' : 'Request reference'}><Input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></FormField>
        </FormGrid>
        <Button disabled={busy || !partner || !reference.trim() || !/^\d{1,10}(\.\d{1,2})?$/.test(amount.trim())}
          onClick={() => void write({ operation: 'request', partnerId: partner, amount: amount.trim(), requestReference: reference.trim() })}>
          {ar ? 'طلب تسوية' : 'Request settlement'}</Button>
        {ledger.settlements.map((s) => <SectionCard key={s.id} title={`${s.requestReference} · ${money(s.amountPiasters)}`}>
          <p>{s.partnerName} · {{ pending: ar ? 'معلق' : 'Pending', approved: ar ? 'معتمد' : 'Approved', rejected: ar ? 'مرفوض' : 'Rejected', paid: ar ? 'مدفوع' : 'Paid' }[s.status]}</p>
          {s.paymentReference && <p><bdi>{s.paymentReference}</bdi></p>}
          {s.status === 'paid' && <Link href={`/proposals/settlements/${encodeURIComponent(s.id)}/print`}>{ar ? 'كشف التسوية' : 'Settlement statement'}</Link>}
          {s.status === 'pending' && <Button disabled={busy} onClick={() => void write({ operation: 'approve', partnerId: s.partnerId, id: s.id })}>{ar ? 'اعتماد' : 'Approve'}</Button>}
          {['pending','approved'].includes(s.status) && <Button variant="secondary" disabled={busy} onClick={() => void write({ operation: 'reject', partnerId: s.partnerId, id: s.id })}>{ar ? 'رفض' : 'Reject'}</Button>}
          {s.status === 'approved' && <>
            <FormField label={ar ? 'مرجع الدفع المؤكد' : 'Confirmed payment reference'}><Input maxLength={120} value={paymentRefs[s.id] ?? ''}
              onChange={(e) => setPaymentRefs((old) => ({ ...old, [s.id]: e.target.value }))} /></FormField>
            <Button disabled={busy || !paymentRefs[s.id]?.trim()} onClick={() => void write({ operation: 'pay', partnerId: s.partnerId, id: s.id, paymentReference: paymentRefs[s.id]?.trim() })}>
              {ar ? 'تسجيل الدفع' : 'Record payment'}</Button>
          </>}
        </SectionCard>)}
      </>}
      {error && <Alert tone="error">{ar ? 'تعذر تنفيذ العملية. تحقق من الرصيد والمراجع وحالة الطلب.' : 'Could not complete the operation. Check the balance, references and request status.'}</Alert>}
    </SectionCard>}
  </>;
}
