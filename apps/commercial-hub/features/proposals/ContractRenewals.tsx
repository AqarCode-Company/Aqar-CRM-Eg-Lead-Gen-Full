'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, DatePicker, FormField, Input } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { RenewalDate, RenewalRecommendation } from '@aqar/contracts/contract-renewal';
import type { ProposalClient } from './proposalService';

export function ContractRenewalForm({ proposalId, version, renewal, client, ar, onSaved }: {
  proposalId: string; version: number; renewal: RenewalDate | null; client: ProposalClient; ar: boolean; onSaved: (value: RenewalDate) => void;
}) {
  const [date, setDate] = useState(renewal?.date ?? '');
  const [lead, setLead] = useState(String(renewal?.leadDays ?? 30));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!client.saveRenewal) return null;
  const save = async () => {
    const leadDays = Number(lead);
    if (!date || !Number.isInteger(leadDays) || leadDays < 1 || leadDays > 180) { setError(true); return; }
    setBusy(true); setError(false);
    try { onSaved(await client.saveRenewal!({ proposalId, version, date, leadDays })); }
    catch { setError(true); } finally { setBusy(false); }
  };
  return <SectionCard title={ar ? 'موعد تجديد العقد' : 'Contract renewal date'}>
    <FormGrid>
      <FormField label={ar ? 'تاريخ التجديد المتفق عليه' : 'Agreed renewal date'}><DatePicker value={date} onChange={setDate} required /></FormField>
      <FormField label={ar ? 'التنبيه قبل الموعد بالأيام' : 'Lead time in days'}><Input value={lead} inputMode="numeric" onChange={(e) => setLead(e.target.value)} /></FormField>
    </FormGrid>
    <Button disabled={busy} onClick={() => void save()}>{ar ? 'حفظ الموعد' : 'Save renewal date'}</Button>
    {error && <Alert tone="error">{ar ? 'تعذر الحفظ. راجع الموعد ونسخة العقد.' : 'Could not save. Check the date and contract version.'}</Alert>}
  </SectionCard>;
}

export function RenewalRecommendations({ client, ar }: { client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<RenewalRecommendation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!client.renewals) return null;
  const refresh = async () => {
    setBusy(true); setError(false);
    try { setItems(await client.renewals!()); } catch { setError(true); } finally { setBusy(false); }
  };
  return <>
    <Button variant="secondary" onClick={() => { setOpen(!open); if (!open) void refresh(); }}>
      {ar ? 'توصيات التجديد' : 'Renewal recommendations'}
    </Button>
    {open && <SectionCard title={ar ? 'العقود القريبة من التجديد' : 'Contracts due for renewal'}>
      <p>{ar ? 'تظهر العقود داخل فترة التنبيه المسجلة، بما فيها المواعيد الفائتة.' : 'Shows contracts within their recorded lead time, including overdue dates.'}</p>
      <Button variant="secondary" disabled={busy} onClick={() => void refresh()}>{ar ? 'تحديث' : 'Refresh'}</Button>
      {busy ? <p>{ar ? 'جار التحميل' : 'Loading'}</p> : error ? <Alert tone="error">{ar ? 'تعذر تحميل التوصيات.' : 'Could not load recommendations.'}</Alert> :
        items.length ? <ul>{items.map((item) => <li key={item.proposalId}>
          <Link href={`/proposals?proposal=${encodeURIComponent(item.proposalId)}`}><bdi>{item.clientName}</bdi></Link>
          {' · '}<bdi>{item.date}</bdi>{' · '}{item.daysRemaining < 0 ? (ar ? 'متأخر' : 'Overdue') : (ar ? 'أيام متبقية' : 'Days remaining')} {Math.abs(item.daysRemaining)}
        </li>)}</ul> : <p>{ar ? 'لا توجد عقود ضمن فترة التنبيه.' : 'No contracts within the reminder window.'}</p>}
    </SectionCard>}
  </>;
}
