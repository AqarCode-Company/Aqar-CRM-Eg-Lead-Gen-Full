'use client';

import { useEffect, useState } from 'react';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { CommercialPartner, ProposalClient } from './proposalService';

export function PartnerAttribution({ client, value, onChange, ar }: {
  client: ProposalClient;
  value: string;
  onChange: (id: string) => void;
  ar: boolean;
}) {
  const [partners, setPartners] = useState<CommercialPartner[]>([]);
  const [name, setName] = useState('');
  const [rate, setRate] = useState('');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState('');
  const [active, setActive] = useState(true);

  const edit = (id: string) => {
    const partner = partners.find((entry) => entry.id === id);
    setEditing(id);
    setName(partner?.name ?? '');
    setRate(partner ? String(partner.commissionBps / 100) : '');
    setActive(partner?.isActive ?? true);
    setError(false);
  };

  useEffect(() => {
    let live = true;
    client.partners?.().then(
      (rows) => { if (live) setPartners(rows); },
      () => { if (live) setError(true); },
    );
    return () => { live = false; };
  }, [client]);

  const create = async () => {
    const percent = Number(rate);
    const bps = Math.round(percent * 100);
    if (!client.savePartner || !name.trim() || !rate.trim() || !Number.isFinite(percent) ||
      percent < 0 || percent > 100 || Math.abs(percent * 100 - bps) > 0.000001) {
      setError(true);
      return;
    }
    setSaving(true);
    setError(false);
    try {
      const partner = await client.savePartner({ ...(editing ? { id: editing } : {}), name: name.trim(), commissionBps: bps, isActive: active });
      setPartners((previous) => [...previous.filter((entry) => entry.id !== partner.id), partner]);
      if (partner.isActive && !editing) onChange(partner.id);
      else if (!partner.isActive && value === partner.id) onChange('');
      edit('');
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title={ar ? 'شريك الإحالة' : 'Referral partner'}>
      <FormField label={ar ? 'الشريك' : 'Partner'}>
        <Select value={value} onValueChange={onChange}>
          <option value="">{ar ? 'بدون إحالة' : 'No referral'}</option>
          {partners.filter((partner) => partner.isActive).map((partner) => (
            <option key={partner.id} value={partner.id}>{partner.name} · {partner.commissionBps / 100}%</option>
          ))}
        </Select>
      </FormField>
      <FormField label={ar ? 'إدارة اتفاق الشريك' : 'Manage partner agreement'}>
        <Select value={editing} onValueChange={edit}>
          <option value="">{ar ? 'شريك جديد' : 'New partner'}</option>
          {partners.map((partner) => (
            <option key={partner.id} value={partner.id}>{partner.name}{partner.isActive ? '' : ar ? ' (متوقف)' : ' (inactive)'}</option>
          ))}
        </Select>
      </FormField>
      <FormGrid>
        <FormField label={ar ? 'اسم شريك جديد' : 'New partner name'}>
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </FormField>
        <FormField label={ar ? 'نسبة العمولة %' : 'Commission rate %'}>
          <Input type="number" min="0" max="100" step="0.01" value={rate} onChange={(event) => setRate(event.target.value)} />
        </FormField>
      </FormGrid>
      {editing && (
        <FormField label={ar ? 'حالة الاتفاق' : 'Agreement status'}>
          <Select value={active ? 'active' : 'inactive'} onValueChange={(next) => setActive(next === 'active')}>
            <option value="active">{ar ? 'نشط' : 'Active'}</option>
            <option value="inactive">{ar ? 'متوقف' : 'Inactive'}</option>
          </Select>
        </FormField>
      )}
      <Button onClick={create} disabled={saving}>{editing ? ar ? 'حفظ الاتفاق' : 'Save agreement' : ar ? 'إضافة شريك' : 'Add partner'}</Button>
      {error && <Alert tone="error">{ar ? 'تعذر تحميل أو حفظ الشريك. راجع الاسم والنسبة.' : 'Could not load or save the partner. Check the name and rate.'}</Alert>}
      <p>{ar ? 'تُحفظ النسبة عند إصدار العرض. استحقاق العمولة يعتمد على التحصيل.' : 'The rate is recorded at issuance. Commission depends on collected funds.'}</p>
    </SectionCard>
  );
}
