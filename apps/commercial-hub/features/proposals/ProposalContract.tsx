'use client';

import { useState } from 'react';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Textarea } from '@aqar/ui/primitives';
import { SectionCard, SummaryLine } from '@aqar/ui/workspace';
import type { CommercialContract, ContractCommand, Proposal, ProposalClient } from './proposalService';
import type { RenewalDate } from '@aqar/contracts/contract-renewal';
import { ContractRenewalForm } from './ContractRenewals';
import { ContractRecurringForm } from './ContractRecurring';
import type { RecurringInvoice, RecurringTerms } from '@aqar/contracts/contract-recurring';
import { RecurringInvoicesPanel } from './RecurringInvoices';

const CHANGE_STATUS = {
  pending: ['معلق', 'Pending'],
  internal_approved: ['معتمد داخليًا', 'Internally approved'],
  approved: ['وافق العميل', 'Client approved'],
  rejected: ['مرفوض', 'Rejected'],
} as const;

export function ProposalContract({ proposal, client, ar }: { proposal: Proposal; client: ProposalClient; ar: boolean }) {
  const [open, setOpen] = useState(false);
  const [contract, setContract] = useState<CommercialContract | null>(null);
  const [renewal, setRenewal] = useState<RenewalDate | null>(null);
  const [recurring, setRecurring] = useState<RecurringTerms | null>(null);
  const [recurringInvoices, setRecurringInvoices] = useState<RecurringInvoice[]>([]);
  const [editing, setEditing] = useState(false);
  const [scope, setScope] = useState('');
  const [terms, setTerms] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [billedChanges, setBilledChanges] = useState<string[]>([]);
  const money = (piasters: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(piasters / 100)} EGP`;

  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setBusy(true);
    setError(false);
    try {
      const current = await client.get(proposal.id);
      setContract(current.contract ?? null);
      setRenewal(current.renewal ?? null);
      setRecurring(current.recurring ?? null);
      setRecurringInvoices(current.recurringInvoices ?? []);
      setBilledChanges((current.documents ?? []).flatMap((doc) => doc.changeRequestId ? [doc.changeRequestId] : []));
    }
    catch { setError(true); } finally { setBusy(false); }
  };
  const bill = async (changeId: string) => {
    if (!client.issueDocument) return;
    setBusy(true); setError(false);
    try {
      await client.issueDocument({ proposalId: proposal.id, changeRequestId: changeId });
      setBilledChanges((previous) => [...previous, changeId]);
    } catch { setError(true); } finally { setBusy(false); }
  };
  const write = async (command: Omit<ContractCommand, 'proposalId'>) => {
    if (!client.writeContract) return;
    setBusy(true);
    setError(false);
    try {
      setContract(await client.writeContract({ ...command, proposalId: proposal.id }));
      setEditing(false);
      setScope(''); setTerms(''); setAmount(''); setReason(''); setReference('');
    } catch { setError(true); } finally { setBusy(false); }
  };
  const newChange = () => {
    const current = contract?.versions.find((version) => version.version === contract.currentVersion);
    if (!current) return;
    setScope(current.scope); setTerms(current.terms); setAmount((current.amountPiasters / 100).toFixed(2));
    setReason(''); setEditing(true); setError(false);
  };
  if (!client.writeContract || proposal.status !== 'accepted' || proposal.currency !== 'EGP') return null;
  return (
    <>
      <Button variant="secondary" onClick={toggle}>{ar ? 'العقد وتغييرات النطاق' : 'Contract and scope changes'}</Button>
      {open && (
        <SectionCard title={ar ? 'العقد وتغييرات النطاق' : 'Contract and scope changes'}>
          <p>{ar ? 'سجّل مرجع موافقة العميل الفعلية. تغيير العقد لا يصدر فاتورة تلقائيًا.' :
            'Record the actual client acceptance reference. Contract changes do not automatically invoice the client.'}</p>
          {!contract && !busy && (
            <>
              <FormField label={ar ? 'نطاق العمل المتفق عليه' : 'Agreed scope'}><Textarea value={scope} maxLength={20000} onChange={(e) => setScope(e.target.value)} /></FormField>
              <FormField label={ar ? 'الشروط' : 'Terms'}><Textarea value={terms} maxLength={20000} onChange={(e) => setTerms(e.target.value)} /></FormField>
              <FormField label={ar ? 'مرجع موافقة العميل' : 'Client acceptance reference'}><Input value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} /></FormField>
              <Button disabled={busy} onClick={() => void write({ operation: 'create', scope, terms, reference })}>
                {ar ? 'تسجيل العقد المتفق عليه' : 'Record agreed contract'}
              </Button>
            </>
          )}
          {contract && (
            <>
              <ContractRenewalForm key={contract.currentVersion} proposalId={proposal.id} version={contract.currentVersion}
                renewal={renewal?.version === contract.currentVersion ? renewal : null} client={client} ar={ar} onSaved={setRenewal} />
              <ContractRecurringForm key={`recurring-${contract.currentVersion}`} proposalId={proposal.id} version={contract.currentVersion}
                terms={recurring?.version === contract.currentVersion ? recurring : null} client={client} ar={ar} onSaved={setRecurring} />
              <RecurringInvoicesPanel proposalId={proposal.id} terms={recurring?.version === contract.currentVersion ? recurring : null}
                invoices={recurringInvoices} client={client} ar={ar} onChange={setRecurringInvoices} />
              {contract.versions.map((version) => (
                <SectionCard key={version.version} title={`${ar ? 'نسخة العقد' : 'Contract version'} ${version.version}`}>
                  <SummaryLine label={ar ? 'الإجمالي دون الضريبة' : 'Total excluding tax'} value={money(version.amountPiasters)} />
                  <p>{version.scope}</p><p>{version.terms}</p>
                  <p>{ar ? 'مرجع الموافقة' : 'Acceptance reference'} <bdi>{version.acceptanceReference}</bdi></p>
                </SectionCard>
              ))}
              {!editing && <Button variant="secondary" onClick={newChange}>{ar ? 'طلب تغيير نطاق' : 'Request scope change'}</Button>}
              {editing && (
                <>
                  <FormField label={ar ? 'النطاق المقترح' : 'Proposed scope'}><Textarea value={scope} maxLength={20000} onChange={(e) => setScope(e.target.value)} /></FormField>
                  <FormField label={ar ? 'الشروط المقترحة' : 'Proposed terms'}><Textarea value={terms} maxLength={20000} onChange={(e) => setTerms(e.target.value)} /></FormField>
                  <FormGrid>
                    <FormField label={ar ? 'الإجمالي الجديد دون الضريبة' : 'New total excluding tax'}><Input value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
                    <FormField label={ar ? 'سبب التغيير' : 'Reason for change'}><Input value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} /></FormField>
                  </FormGrid>
                  <Button disabled={busy} onClick={() => void write({ operation: 'request', scope, terms, amount, reason })}>{ar ? 'إرسال الطلب' : 'Submit change'}</Button>
                  <Button variant="secondary" onClick={() => setEditing(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button>
                </>
              )}
              {contract.changes.map((change) => (
                <SectionCard key={change.id} title={`${ar ? 'طلب تغيير على النسخة' : 'Change to version'} ${change.baseVersion} · ${CHANGE_STATUS[change.status][ar ? 0 : 1]}`}>
                  <p>{change.reason}</p><p>{change.scope}</p><p>{change.terms}</p>
                  <SummaryLine label={ar ? 'الإجمالي المقترح' : 'Proposed total'} value={money(change.amountPiasters)} />
                  {change.status === 'approved' && client.issueDocument && (() => {
                    const base = contract.versions.find((version) => version.version === change.baseVersion);
                    if (!base || change.amountPiasters <= base.amountPiasters) return (
                      <p>{ar ? 'التخفيض يحتاج مستند دائن منفصل.' : 'A reduction requires a separate credit document.'}</p>
                    );
                    return billedChanges.includes(change.id)
                      ? <p>{ar ? 'فاتورة التغيير صدرت.' : 'Change invoice issued.'}</p>
                      : <Button disabled={busy} variant="secondary" onClick={() => void bill(change.id)}>
                        {ar ? 'إصدار فاتورة التغيير الداخلية' : 'Issue internal change invoice'}
                      </Button>;
                  })()}
                  {change.status === 'pending' && <Button disabled={busy} onClick={() => void write({ operation: 'internal_approve', changeId: change.id })}>
                    {ar ? 'اعتماد داخلي' : 'Approve internally'}
                  </Button>}
                  {['pending', 'internal_approved'].includes(change.status) && (
                    <>
                      <FormField label={ar ? 'مرجع القرار' : 'Decision reference'}>
                        <Input value={decisions[change.id] ?? ''} maxLength={120}
                          onChange={(e) => setDecisions((previous) => ({ ...previous, [change.id]: e.target.value }))} />
                      </FormField>
                      {change.status === 'internal_approved' && <Button disabled={busy} onClick={() => void write({
                        operation: 'approve', changeId: change.id, reference: decisions[change.id],
                      })}>{ar ? 'تسجيل موافقة العميل' : 'Record client approval'}</Button>}
                      <Button variant="secondary" disabled={busy} onClick={() => void write({
                        operation: 'reject', changeId: change.id, reference: decisions[change.id],
                      })}>{ar ? 'تسجيل الرفض' : 'Record rejection'}</Button>
                    </>
                  )}
                </SectionCard>
              ))}
            </>
          )}
          {error && <Alert tone="error">{ar ? 'تعذر الحفظ. راجع البيانات والنسخة الحالية.' : 'Could not save. Check the fields and current version.'}</Alert>}
        </SectionCard>
      )}
    </>
  );
}
