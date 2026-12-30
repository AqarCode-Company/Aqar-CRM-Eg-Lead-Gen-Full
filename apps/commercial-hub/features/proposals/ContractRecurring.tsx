'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Alert, FormGrid, Stack } from '@aqar/ui/layout';
import { Button, DatePicker, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { SectionCard, SummaryLine } from '@aqar/ui/workspace';
import type { RecurringCadence, RecurringRevenue, RecurringTerms } from '@aqar/contracts/contract-recurring';
import type { ProposalClient } from './proposalService';

const money = (piasters: number, ar: boolean) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG',
  { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(piasters / 100)} EGP`;

export function ContractRecurringForm({ proposalId, version, terms, client, ar, onSaved }: {
  proposalId: string; version: number; terms: RecurringTerms | null; client: ProposalClient; ar: boolean; onSaved: (terms: RecurringTerms) => void;
}) {
  const [cadence, setCadence] = useState<RecurringCadence>('monthly');
  const [amount, setAmount] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!client.saveRecurring) return null;
  const save = async () => {
    setBusy(true); setError(false);
    try { onSaved(await client.saveRecurring!({ proposalId, version, cadence, amount, startsOn, endsOn: endsOn || null, description, reference })); }
    catch { setError(true); } finally { setBusy(false); }
  };
  return <SectionCard title={ar ? 'الصيانة والخدمات المتكررة' : 'Maintenance and recurring services'}>
    {terms ? <Stack space="tight">
      <SummaryLine label={ar ? 'المبلغ المتفق عليه' : 'Agreed amount'} value={money(terms.amountPiasters, ar)} />
      <p>{terms.cadence === 'monthly' ? ar ? 'شهريًا' : 'Monthly' : ar ? 'سنويًا' : 'Yearly'} · <bdi>{terms.startsOn}</bdi> {terms.endsOn && <>– <bdi>{terms.endsOn}</bdi></>}</p>
      <p>{terms.description}</p><p>{ar ? 'مرجع الموافقة' : 'Acceptance reference'} · <bdi>{terms.reference}</bdi></p>
      <p>{ar ? 'لتغيير الشروط سجّل نسخة عقد جديدة.' : 'Record a new agreed contract version to change these terms.'}</p>
    </Stack> : <Stack>
      <p>{ar ? 'سجّل الشروط المتفق عليها. التسجيل لا يصدر فاتورة أو يسحب مبلغًا.' : 'Record agreed terms. This does not issue an invoice or charge the client.'}</p>
      <FormGrid>
        <FormField label={ar ? 'الدورية' : 'Billing frequency'}><Select value={cadence} onValueChange={value => setCadence(value === 'yearly' ? 'yearly' : 'monthly')}>
          <option value="monthly">{ar ? 'شهري' : 'Monthly'}</option><option value="yearly">{ar ? 'سنوي' : 'Yearly'}</option>
        </Select></FormField>
        <FormField label={ar ? 'المبلغ لكل فترة بالجنيه' : 'Amount per period in EGP'}><Input value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></FormField>
        <FormField label={ar ? 'تاريخ البداية' : 'Start date'}><DatePicker aria-label={ar ? 'تاريخ البداية' : 'Start date'} value={startsOn} onChange={setStartsOn} required /></FormField>
        <FormField label={ar ? 'تاريخ النهاية غير شامل (اختياري)' : 'End date, exclusive (optional)'}><DatePicker aria-label={ar ? 'تاريخ النهاية غير شامل (اختياري)' : 'End date, exclusive (optional)'} value={endsOn} onChange={setEndsOn} /></FormField>
      </FormGrid>
      <FormField label={ar ? 'وصف الخدمة' : 'Service description'}><Textarea value={description} maxLength={2000} onChange={e => setDescription(e.target.value)} /></FormField>
      <FormField label={ar ? 'مرجع موافقة العميل' : 'Client acceptance reference'}><Input value={reference} maxLength={120} onChange={e => setReference(e.target.value)} /></FormField>
      <Button disabled={busy || !amount || !startsOn || !description.trim() || !reference.trim()} onClick={() => void save()}>{ar ? 'حفظ الشروط' : 'Save recurring terms'}</Button>
      {error && <Alert tone="error">{ar ? 'تعذر الحفظ. راجع المبلغ والتواريخ ونسخة العقد.' : 'Could not save. Check the amount, dates and contract version.'}</Alert>}
    </Stack>}
  </SectionCard>;
}

export function RecurringRevenuePanel({ client, ar }: { client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<RecurringRevenue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!client.recurringRevenue) return null;
  const refresh = async () => {
    setBusy(true); setError(false);
    try { setRows(await client.recurringRevenue!()); } catch { setError(true); } finally { setBusy(false); }
  };
  return <>
    <Button variant="secondary" onClick={() => { setOpen(!open); if (!open) void refresh(); }}>{ar ? 'الإيرادات المتكررة المجدولة' : 'Scheduled recurring revenue'}</Button>
    {open && <SectionCard title={ar ? 'الإيراد الشهري المكافئ' : 'Monthly recurring run rate'}>
      <Stack>
        <p>{ar ? 'القيم المتفق عليها للعقود السارية، وتشمل تحويل السنوي لمكافئ شهري. لا تمثل مبالغ محصلة.' : 'Agreed amounts for current contracts, with yearly terms converted to a monthly equivalent. These are not collections.'}</p>
        <Button variant="secondary" disabled={busy} onClick={() => void refresh()}>{ar ? 'تحديث' : 'Refresh'}</Button>
        {busy ? <p>{ar ? 'جار التحميل' : 'Loading'}</p> : error ? <Alert tone="error">{ar ? 'تعذر تحميل الإيراد.' : 'Could not load revenue.'}</Alert> : rows && <>
          <SummaryLine label={ar ? 'الإجمالي الشهري' : 'Monthly total'} value={money(rows.reduce((sum, row) => sum + row.monthlyPiasters, 0), ar)} />
          {rows.map(row => <p key={row.proposalId}><Link href={`/proposals?proposal=${encodeURIComponent(row.proposalId)}`}><bdi>{row.clientName}</bdi></Link> · {money(row.monthlyPiasters, ar)}</p>)}
        </>}
      </Stack>
    </SectionCard>}
  </>;
}
