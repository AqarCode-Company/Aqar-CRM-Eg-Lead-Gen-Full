import React, { useEffect, useMemo, useState } from 'react';
import { websiteStatusLabel } from '../crm/companyLabels';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useScope } from '@aqar/ui/shell/scope';
import { placeDefaults, sectorsInMarket } from '../crm/scopeDefaults';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { normalizePhoneNumber } from '@aqar/shared-utils';
import { findPotentialDuplicates, quickAddCompany } from '../crm/crmService';
import type { Company, ReferenceDataBundle, WebsiteStatus } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { Button, Checkbox, Dialog, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';

import { Form } from '@aqar/ui/form';

/**
 * The call-time entry point.
 *
 * It is deliberately smaller than the company form: while the phone is still in the operator's hand
 * the dialog asks for the company, the sector, the country and - if they already have them - the
 * phone, a contact and a note. `quickAddCompany` writes the company, its first opportunity, its
 * primary contact and the note in one batch, so a save from here lands the record the pipeline and
 * the directory both need. The duplicate check runs while they type, not on submit, because the
 * useful moment to learn "this hotel is already in the CRM" is before the form is filled.
 */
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
  const scope = useScope();
  // The quick add starts in the market and the place picked in the header (BR-74).
  const marketSectors = useMemo(() => sectorsInMarket(refs.sectors, scope.market), [refs.sectors, scope.market]);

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
      setSectorId((prev) => (marketSectors.some((sector) => sector.id === prev) ? prev : marketSectors[0]?.id || ''));
      const startPlace = placeDefaults(scope.place, refs.regions, new Set(refs.countries.map((c) => c.id)));
      if (startPlace.countryId) {
        setCountryId(startPlace.countryId);
        setGovernorateId(startPlace.governorateId);
      } else {
        setCountryId((prev) => prev || refs.countries[0]?.id || '');
      }
      setErrorMsg(null);
      setDuplicates([]);
      setAllowDuplicate(false);
    }
  }, [open, refs, marketSectors, scope.place]);

  const governorates = refs.regions.filter(
    (r) => r.countryId === countryId && r.level === 'governorate',
  );

  // Debounced duplicate check while typing name or phone
  useEffect(() => {
    if (!open || !user || !countryId) return;
    if (companyName.trim().length < 2 && phone.trim().length < 6) {
      // Nothing to clear: a fresh array here is a state change on every pass, which re-runs this
      // effect for any caller whose session object is not referentially stable.
      setDuplicates((prev) => (prev.length === 0 ? prev : []));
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
      showToast(t('quickAdd.saved'));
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
      closeLabel={t('common.close')}
      footer={
        <div className="crm-row" data-justify="end">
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
      <Form id="quick-add-form" onSubmit={(e) => void handleSubmit(e, false)} className="crm-stack">
        {errorMsg && (
          <div className="crm-alert" data-tone="error" role="alert">
            {errorMsg}
          </div>
        )}

        <FormField label={t('quickAdd.companyName')} required>
          <Input
            autoFocus
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder={t('quickAdd.companyNamePlaceholder')}
            required
          />
        </FormField>

        <div className="crm-grid-2">
          <FormField label={t('companies.sector')} required>
            <Select value={sectorId} onChange={(e) => setSectorId(e.target.value)} required>
              {marketSectors.map((s) => (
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

        <div className="crm-grid-2">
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

        <div className="crm-grid-2">
          <FormField label={t('contacts.fullName')}>
            <Input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={t('quickAdd.contactNamePlaceholder')}
            />
          </FormField>

          <FormField label={t('companies.websiteStatus')}>
            <Select
              value={websiteStatus}
              onChange={(e) => setWebsiteStatus(e.target.value as WebsiteStatus)}
            >
              {(['unknown', 'none', 'outdated', 'ota_only', 'active'] as WebsiteStatus[]).map((st) => (
                <option key={st} value={st}>
                  {websiteStatusLabel(st, t, locale)}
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
            placeholder={t('quickAdd.notePlaceholder')}
          />
        </FormField>

        {duplicates.length > 0 && (
          <div className="crm-inset" data-tone="warning" aria-live="polite">
            <div className="crm-row text-xs font-semibold text-[var(--warning-text)]" data-wrap="false">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('companies.duplicateWarning')}</span>
            </div>
            <ul className="crm-stack text-xs text-[var(--foreground)]">
              {duplicates.map((dup) => (
                <li key={dup.id} className="crm-row" data-justify="between">
                  {onOpenExisting ? (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExisting(dup.id);
                        onClose();
                      }}
                      className="text-start underline hover:text-[var(--accent-text)] cursor-pointer"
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
            <label className="crm-row text-xs text-[var(--foreground)] cursor-pointer" data-wrap="false">
              <Checkbox
                checked={allowDuplicate}
                onCheckedChange={setAllowDuplicate}
                aria-label={t('quickAdd.confirmDuplicate')}
              />
              <span>{t('quickAdd.confirmDuplicate')}</span>
            </label>
          </div>
        )}

      </Form>
    </Dialog>
  );
}
