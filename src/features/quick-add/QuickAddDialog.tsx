import React, { useEffect, useState } from 'react';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { normalizePhoneNumber } from '../../lib/phone';
import { findPotentialDuplicates, quickAddCompany } from '../../services/crmService';
import type { Company, ReferenceDataBundle, WebsiteStatus } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import { Button, Checkbox, Dialog, FormField, Input, Select, Textarea } from '../../components/ui/Primitives';

import { Form } from '../../components/ui/Form';
interface QuickAddDialogProps {
  open: boolean;
  onClose: () => void;
  refs: ReferenceDataBundle;
  onCreated: (companyId: string, openDetail: boolean) => void;
  onOpenExisting?: (companyId: string) => void;
}

export function QuickAddDialog({
  open,
  onClose,
  refs,
  onCreated,
  onOpenExisting,
}: QuickAddDialogProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [companyName, setCompanyName] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [countryId, setCountryId] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [phone, setPhone] = useState('');
  const [contactName, setContactName] = useState('');
  const [websiteStatus, setWebsiteStatus] = useState<WebsiteStatus>('unknown');
  const [demoUrl, setDemoUrl] = useState('');
  const [note, setNote] = useState('');
  const [duplicates, setDuplicates] = useState<Company[]>([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateRequestGuard] = useState(createRequestSequenceGuard);

  useEffect(() => {
    if (open) {
      setSectorId((prev) => prev || refs.sectors[0]?.id || '');
      setCountryId((prev) => prev || refs.countries[0]?.id || '');
      setErrorMsg(null);
      setDuplicates([]);
      setAllowDuplicate(false);
    }
  }, [open, refs]);

  const governorates = refs.regions.filter(
    (r) => r.countryId === countryId && r.level === 'governorate',
  );

  // Debounced duplicate check while typing name or phone
  useEffect(() => {
    if (!open || !user || !countryId) return;
    if (companyName.trim().length < 2 && phone.trim().length < 6) {
      setDuplicates([]);
      return;
    }

    const requestId = duplicateRequestGuard.begin();
    const timer = setTimeout(async () => {
      try {
        const country = refs.countries.find((c) => c.id === countryId);
        const phoneRes = normalizePhoneNumber(phone, country?.callingCode ?? '+20');
        const found = await findPotentialDuplicates(
          user.uid,
          companyName.trim(),
          countryId,
          phoneRes.e164,
        );
        if (duplicateRequestGuard.isCurrent(requestId)) setDuplicates(found);
      } catch {
        // Passive duplicate checks must not block quick-add interaction.
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      duplicateRequestGuard.invalidate();
    };
  }, [open, user, companyName, phone, countryId, refs.countries]);

  const handleSubmit = async (e: React.FormEvent, openDetail = false) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const id = await quickAddCompany(
        user.uid,
        user.email || user.uid,
        {
          companyName: companyName.trim(),
          sectorId,
          countryId,
          governorateId: governorateId || null,
          phone: phone.trim() || null,
          contactName: contactName.trim() || null,
          websiteStatus,
          demoUrl: demoUrl.trim() || null,
          note: note.trim() || null,
          allowDuplicate,
        },
        refs,
      );
      showToast(
        locale === 'ar' ? 'تمت إضافة الشركة بنجاح' : 'Company added successfully',
      );
      setCompanyName('');
      setPhone('');
      setContactName('');
      setWebsiteStatus('unknown');
      setDemoUrl('');
      setNote('');
      setGovernorateId('');
      setDuplicates([]);
      setAllowDuplicate(false);
      onCreated(id, openDetail);
      onClose();
    } catch (err) {
      setErrorMsg(formatAppError(err, locale));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('quickAdd.title')}
      subtitle={t('quickAdd.subtitle')}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            loading={submitting}
            onClick={(e) => void handleSubmit(e, true)}
          >
            {t('quickAdd.saveAndOpen')}
          </Button>
          <Button size="sm" type="submit" form="quick-add-form" loading={submitting}>
            {t('quickAdd.saveAndClose')}
          </Button>
        </div>
      }
    >
      <Form id="quick-add-form" onSubmit={(e) => void handleSubmit(e, false)} className="space-y-4">
        {errorMsg && (
          <div className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-muted)] p-3 text-xs text-[var(--error)]">
            {errorMsg}
          </div>
        )}

        <FormField
          label={locale === 'ar' ? 'اسم الشركة / المنشأة' : 'Company Name'}
          required
        >
          <Input
            autoFocus
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder={locale === 'ar' ? 'مثال: فندق النيل جاردن' : 'e.g. Nile Garden Hotel'}
            required
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label={t('companies.sector')} required>
            <Select value={sectorId} onChange={(e) => setSectorId(e.target.value)} required>
              {refs.sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {locale === 'ar' ? s.nameAr : s.nameEn}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label={t('companies.country')} required>
            <Select
              value={countryId}
              onChange={(e) => {
                setCountryId(e.target.value);
                setGovernorateId('');
              }}
              required
            >
              {refs.countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {locale === 'ar' ? c.nameAr : c.nameEn} ({c.callingCode})
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label={t('companies.governorate')}>
            <Select value={governorateId} onChange={(e) => setGovernorateId(e.target.value)}>
              <option value="">{t('common.none')}</option>
              {governorates.map((g) => (
                <option key={g.id} value={g.id}>
                  {locale === 'ar' ? g.nameAr : g.nameEn}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label={t('companies.phone')}>
            <Input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+20 10..."
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label={t('contacts.fullName')}>
            <Input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={locale === 'ar' ? 'اسم المسؤول (اختياري)' : 'Contact person (optional)'}
            />
          </FormField>

          <FormField label={t('companies.websiteStatus')}>
            <Select
              value={websiteStatus}
              onChange={(e) => setWebsiteStatus(e.target.value as WebsiteStatus)}
            >
              {(['unknown', 'none', 'outdated', 'ota_only', 'active'] as WebsiteStatus[]).map((st) => (
                <option key={st} value={st}>
                  {t(`companies.websiteStatuses.${st}`)}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField label={t('companies.demoUrl')}>
          <Input
            dir="ltr"
            value={demoUrl}
            onChange={(e) => setDemoUrl(e.target.value)}
            placeholder={t('companies.demoUrlPlaceholder')}
          />
        </FormField>

        <FormField label={t('common.notes')}>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              locale === 'ar'
                ? 'ملخص سريع للمكالمة أو الاحتياج الرقمي...'
                : 'Quick call note or digital need...'
            }
          />
        </FormField>

        {duplicates.length > 0 && (
          <div className="rounded-xl border border-[var(--warning)]/50 bg-[var(--warning-muted)] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warning)]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('companies.duplicateWarning')}</span>
            </div>
            <ul className="space-y-1 text-xs text-[var(--foreground)]">
              {duplicates.map((dup) => (
                <li key={dup.id} className="flex items-center justify-between gap-2">
                  {onOpenExisting ? (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExisting(dup.id);
                        onClose();
                      }}
                      className="text-start underline hover:text-[var(--accent)] cursor-pointer"
                    >
                      {dup.nameAr || dup.nameEn}
                    </button>
                  ) : (
                    <span>{dup.nameAr || dup.nameEn}</span>
                  )}
                  <span className="font-mono-tech text-[var(--muted-foreground)]">
                    {dup.phoneE164 || dup.regionLabel || '—'}
                  </span>
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 text-xs text-[var(--foreground)] pt-1 cursor-pointer">
              <Checkbox
                checked={allowDuplicate}
                onCheckedChange={setAllowDuplicate}
              />
              <span>
                {locale === 'ar'
                  ? 'أؤكد أن هذه منشأة مختلفة وأرغب في حفظها'
                  : 'Confirm this is a distinct company and save anyway'}
              </span>
            </label>
          </div>
        )}

      </Form>
    </Dialog>
  );
}
