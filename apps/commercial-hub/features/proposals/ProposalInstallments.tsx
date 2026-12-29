'use client';

import { useState } from 'react';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, DatePicker, FormField, Input } from '@aqar/ui/primitives';
import type { ProposalInstallment } from '@aqar/contracts/proposal-installments';
import type { Proposal, ProposalClient } from './proposalService';

export function ProposalInstallments({ proposal, client, terms, canCreate, ar, onSaved }: {
  proposal: Proposal; client: ProposalClient; terms: ProposalInstallment[]; canCreate: boolean; ar: boolean; onSaved: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState([{ dueDate: '', amount: '' }, { dueDate: '', amount: '' }]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = (n: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG', { minimumFractionDigits: 2 }).format(n / 100)} EGP`;
  const update = (index: number, field: 'dueDate' | 'amount', value: string) =>
    setDraft((items) => items.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const save = async () => {
    if (!client.saveInstallments || draft.some((t) => !t.dueDate || !/^\d{1,10}(\.\d{1,2})?$/.test(t.amount))) { setError(true); return; }
    setBusy(true); setError(false);
    try {
      await client.saveInstallments({ proposalId: proposal.id, terms: draft });
      setEditing(false);
      await onSaved();
    } catch { setError(true); } finally { setBusy(false); }
  };
  return <section aria-label={ar ? 'جدول الأقساط' : 'Installment schedule'}>
    {terms.length > 0 ? <>
      <h3>{ar ? 'جدول الأقساط' : 'Installment schedule'}</h3>
      <ol>{terms.map((term) => <li key={term.position}>
        <bdi>{term.dueDate}</bdi> · {money(term.amountPiasters)} · {ar ? 'المتبقي' : 'Outstanding'} {money(term.outstandingPiasters)}
      </li>)}</ol>
    </> : canCreate && client.saveInstallments && (editing ? <>
      <p>{ar ? 'أدخل أقساطًا مجموعها يساوي إجمالي العرض قبل الضريبة. لا يمكن تعديل الجدول بعد حفظه.' :
        'Enter terms that total the proposal before tax. Saved terms cannot be edited.'}</p>
      {draft.map((term, index) => <FormGrid key={index}>
        <FormField label={`${ar ? 'تاريخ الاستحقاق' : 'Due date'} ${index + 1}`}>
          <DatePicker value={term.dueDate} onChange={(value) => update(index, 'dueDate', value)}
            aria-label={`${ar ? 'تاريخ الاستحقاق' : 'Due date'} ${index + 1}`} required />
        </FormField>
        <FormField label={`${ar ? 'المبلغ بالجنيه' : 'Amount in EGP'} ${index + 1}`}>
          <Input inputMode="decimal" value={term.amount} onChange={(e) => update(index, 'amount', e.target.value)} />
        </FormField>
        {draft.length > 2 && <Button variant="secondary" onClick={() => setDraft(draft.filter((_, i) => i !== index))}>{ar ? 'حذف القسط' : 'Remove term'}</Button>}
      </FormGrid>)}
      {draft.length < 24 && <Button variant="secondary" onClick={() => setDraft([...draft, { dueDate: '', amount: '' }])}>{ar ? 'إضافة قسط' : 'Add term'}</Button>}
      <Button disabled={busy} onClick={() => void save()}>{ar ? 'حفظ الجدول المتفق عليه' : 'Save agreed schedule'}</Button>
      <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button>
      {error && <Alert tone="error">{ar ? 'راجع التواريخ والمبالغ ومجموع العرض.' : 'Check dates, amounts and the proposal total.'}</Alert>}
    </> : <Button variant="secondary" onClick={() => setEditing(true)}>{ar ? 'تسجيل جدول الأقساط' : 'Record installment schedule'}</Button>)}
  </section>;
}
