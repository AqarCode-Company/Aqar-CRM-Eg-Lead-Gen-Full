import React, { useEffect, useMemo, useState } from 'react';
import { websiteStatusLabel } from '../crm/companyLabels';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useScope } from '@aqar/ui/shell/scope';
import { placeDefaults, sectorsInMarket } from '../crm/scopeDefaults';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { dateInputInTimezone, dateTimeInTimezoneToUtc } from '../activities/timezone';
import { normalizePhoneNumber } from '@aqar/shared-utils';
import {
  createCompany,
  findPotentialDuplicates,
  updateCompany,
} from '../crm/crmService';
import type { Company, ReferenceDataBundle, WebsiteStatus } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { inferLocationHierarchy, qualifierForCountry } from '../crm/location';
import { Button, Checkbox, DatePicker, Dialog, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';

import { Form } from '@aqar/ui/form';
interface CompanyFormDialogProps {
  open: boolean;
  onClose: () => void;
  refs: ReferenceDataBundle;
  editingCompany?: Company | null;
  timezone: string;
  onSaved: (companyId: string) => void;
}

export function CompanyFormDialog({
  open,
  onClose,
  refs,
  editingCompany,
  timezone,
  onSaved,
}: CompanyFormDialogProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const scope = useScope();
  // A new client starts in the market and the place picked in the header (BR-74).
  const marketSectors = useMemo(() => sectorsInMarket(refs.sectors, scope.market), [refs.sectors, scope.market]);

  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [countryId, setCountryId] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [regionLabel, setRegionLabel] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [roomCount, setRoomCount] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [websiteStatus, setWebsiteStatus] = useState<WebsiteStatus>('none');
  const [sourceId, setSourceId] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [currentStageCode, setCurrentStageCode] = useState('new');
  const [nextAction, setNextAction] = useState('');
  const [nextActionDue, setNextActionDue] = useState('');
  const [notes, setNotes] = useState('');

  const [duplicates, setDuplicates] = useState<Company[]>([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateRequestGuard] = useState(createRequestSequenceGuard);

  // Seed from the record's own columns first. The inference is only a fallback for
  // records whose stored ids are missing, because inference can return nothing for a
  // label it does not recognise, and an empty field on an edit form reads as lost data
  // and then gets written back as null on save.
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setDuplicates([]);
    setAllowDuplicate(false);

    if (editingCompany) {
      const inferredLoc = inferLocationHierarchy(editingCompany, refs.regions, qualifierForCountry(editingCompany.countryId));
      setNameAr(editingCompany.nameAr ?? '');
      setNameEn(editingCompany.nameEn ?? '');
      setSectorId(editingCompany.sectorId);
      setCountryId(editingCompany.countryId);
      setGovernorateId(editingCompany.governorateId ?? inferredLoc.governorateId ?? '');
      setCityId(editingCompany.cityId ?? inferredLoc.cityId ?? '');
      setAreaId(editingCompany.areaId ?? inferredLoc.areaId ?? '');
      setRegionLabel(editingCompany.regionLabel ?? '');
      setPropertyType(editingCompany.propertyType ?? '');
      setRoomCount(editingCompany.roomCount !== null ? String(editingCompany.roomCount) : '');
      setAddress(editingCompany.address ?? '');
      setPhone(editingCompany.phone ?? editingCompany.phoneE164 ?? '');
      setEmail(editingCompany.email ?? '');
      setWebsite(editingCompany.website ?? '');
      setDemoUrl(editingCompany.demoUrl ?? '');
      setWebsiteStatus(editingCompany.websiteStatus);
      setSourceId(editingCompany.sourceId ?? '');
      setSelectedTags(editingCompany.tagIds ?? []);
      setCurrentStageCode(editingCompany.currentStageCode ?? 'new');
      setNextAction(editingCompany.nextAction ?? '');
      setNextActionDue(dateInputInTimezone(editingCompany.nextActionDueAt, timezone));
      setNotes(editingCompany.notes ?? '');
    } else {
      setNameAr('');
      setNameEn('');
      const startPlace = placeDefaults(scope.place, refs.regions, new Set(refs.countries.map((c) => c.id)));
      setSectorId(marketSectors[0]?.id ?? '');
      setCountryId(startPlace.countryId || (refs.countries[0]?.id ?? ''));
      setGovernorateId(startPlace.governorateId);
      setCityId(startPlace.cityId);
      setAreaId(startPlace.areaId);
      setRegionLabel('');
      setPropertyType('');
      setRoomCount('');
      setAddress('');
      setPhone('');
      setEmail('');
      setWebsite('');
      setDemoUrl('');
      setWebsiteStatus('none');
      setSourceId('');
      setSelectedTags([]);
      setCurrentStageCode('new');
      setNextAction('');
      setNextActionDue('');
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingCompany?.id]);

  const governorates = refs.regions.filter(
    (r) => r.countryId === countryId && r.level === 'governorate',
  );
  const cities = refs.regions.filter(
    (r) =>
      r.countryId === countryId &&
      r.level !== 'governorate' &&
      (!governorateId || r.parentId === governorateId || r.id === cityId),
  );
  const stages = refs.pipelineStages.filter((s) => s.sectorId === sectorId);
  // A client being edited keeps its own type in the list even when the header names another market.
  const sectorOptions = marketSectors.some((s) => s.id === sectorId)
    ? marketSectors
    : [...refs.sectors.filter((s) => s.id === sectorId), ...marketSectors];

  useEffect(() => {
    if (!open || !user || !countryId || editingCompany) return;
    const primaryName = (nameAr || nameEn).trim();
    if (primaryName.length < 2 && phone.trim().length < 6) {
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
          primaryName,
          countryId,
          phoneRes.e164,
        );
        if (duplicateRequestGuard.isCurrent(requestId)) setDuplicates(found);
      } catch {
        // Passive duplicate checks must not block form interaction.
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      duplicateRequestGuard.invalidate();
    };
  }, [open, user, nameAr, nameEn, phone, countryId, editingCompany, refs.countries]);

  const toggleTag = (tagId: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setSubmitting(true);

    const parsedRooms = roomCount.trim() ? Number.parseInt(roomCount.trim(), 10) : null;
    const payload = {
      nameAr: nameAr.trim() || null,
      nameEn: nameEn.trim() || null,
      sectorId,
      countryId,
      governorateId: governorateId || null,
      cityId: cityId || null,
      areaId: areaId || null,
      regionLabel: regionLabel.trim() || null,
      propertyType: propertyType.trim() || null,
      roomCount: parsedRooms !== null && !Number.isNaN(parsedRooms) ? parsedRooms : null,
      address: address.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      website: website.trim() || null,
      demoUrl: demoUrl.trim() || null,
      websiteStatus,
      sourceId: sourceId || null,
      tagIds: selectedTags,
      currentStageCode,
      nextAction: nextAction.trim() || null,
      nextActionDueAt: nextActionDue ? dateTimeInTimezoneToUtc(nextActionDue, '09:00', timezone) : null,
      notes: notes.trim() || null,
      allowDuplicate,
    };

    try {
      if (editingCompany) {
        await updateCompany(
          user.uid,
          user.email || user.uid,
          editingCompany.id,
          payload,
          editingCompany,
          refs,
        );
        showToast(locale === 'ar' ? 'تم تحديث بيانات الشركة' : 'Company updated');
        onSaved(editingCompany.id);
      } else {
        const id = await createCompany(user.uid, user.email || user.uid, payload, refs);
        showToast(locale === 'ar' ? 'تم إنشاء الشركة' : 'Company created');
        onSaved(id);
      }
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
      title={editingCompany ? t('companies.editCompany') : t('companies.addCompany')}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="crm-row" data-wrap="false" data-justify="end">
          <Button variant="secondary" size="sm" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" type="submit" form="company-form" loading={submitting}>
            {t('common.save')}
          </Button>
        </div>
      }
    >
      <Form id="company-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-[var(--space-4)]">
        {errorMsg && (
          <div className="crm-alert" data-tone="error">
            {errorMsg}
          </div>
        )}

        <div className="crm-grid-2">
          <FormField label={t('companies.nameAr')}>
            <Input
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="فندق..."
            />
          </FormField>
          <FormField label={t('companies.nameEn')}>
            <Input
              dir="ltr"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="Hotel / Company Name"
            />
          </FormField>
        </div>

        <div className="crm-grid-3">
          <FormField label={t('companies.sector')} required>
            <Select value={sectorId} onChange={(e) => setSectorId(e.target.value)} required>
              {sectorOptions.map((s) => (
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
                setCityId('');
              }}
              required
            >
              {refs.countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {locale === 'ar' ? c.nameAr : c.nameEn}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label={t('companies.stage')}>
            <Select
              value={currentStageCode}
              onChange={(e) => setCurrentStageCode(e.target.value)}
            >
              {stages.map((st) => (
                <option key={st.id} value={st.code}>
                  {locale === 'ar' ? st.nameAr : st.nameEn}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="crm-grid-3">
          <FormField label={t('companies.governorate')}>
            <Select
              value={governorateId}
              onChange={(e) => {
                setGovernorateId(e.target.value);
                setCityId('');
              }}
            >
              <option value="">{t('common.none')}</option>
              {governorates.map((g) => (
                <option key={g.id} value={g.id}>
                  {locale === 'ar' ? g.nameAr : g.nameEn}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label={t('companies.city')}>
            <Select value={cityId} onChange={(e) => setCityId(e.target.value)}>
              <option value="">{t('common.none')}</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {locale === 'ar' ? c.nameAr : c.nameEn}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label={t('companies.regionLabel')}>
            <Input
              value={regionLabel}
              onChange={(e) => setRegionLabel(e.target.value)}
              placeholder={locale === 'ar' ? 'الجونة / وسط البلد' : 'District / Area'}
            />
          </FormField>
        </div>

        <div className="crm-grid-3">
          <FormField label={t('companies.propertyType')}>
            <Input
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              placeholder={locale === 'ar' ? 'فندق 4 نجوم / مطور' : '4-Star Hotel / Agency'}
            />
          </FormField>
          <FormField label={t('companies.roomCount')}>
            <Input
              dir="ltr"
              type="number"
              min={0}
              value={roomCount}
              onChange={(e) => setRoomCount(e.target.value)}
            />
          </FormField>
          <FormField label={t('companies.source')}>
            <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
              <option value="">{t('common.none')}</option>
              {refs.sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {locale === 'ar' ? src.nameAr : src.nameEn}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="crm-grid-2">
          <FormField label={t('companies.phone')}>
            <Input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+20 10..."
            />
          </FormField>
          <FormField label={t('companies.email')}>
            <Input
              dir="ltr"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="info@company.com"
            />
          </FormField>
        </div>

        <div className="crm-grid-2">
          <FormField label={t('companies.website')}>
            <Input
              dir="ltr"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://..."
            />
          </FormField>
          <FormField label={t('companies.websiteStatus')}>
            <Select
              value={websiteStatus}
              onChange={(e) => setWebsiteStatus(e.target.value as WebsiteStatus)}
            >
              {(['none', 'outdated', 'active', 'ota_only', 'unknown'] as WebsiteStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {websiteStatusLabel(st, t, locale)}
                  </option>
                ),
              )}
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

        <FormField label={t('companies.address')}>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} />
        </FormField>

        <div className="crm-grid-2">
          <FormField label={t('companies.nextAction')}>
            <Input value={nextAction} onChange={(e) => setNextAction(e.target.value)} />
          </FormField>
          <FormField label={t('companies.nextActionDue')}>
            <DatePicker
              value={nextActionDue}
              onChange={setNextActionDue}
            />
          </FormField>
        </div>

        <FormField label={t('companies.tags')}>
          <div className="flex flex-wrap gap-[var(--space-2)]">
            {refs.tags.map((tag) => {
              const active = selectedTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  className={`h-8 px-[var(--space-3)] rounded-[var(--radius-card)] border text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--success-muted)] text-[var(--accent-text)]'
                      : 'border-[var(--border)] bg-[var(--canvas)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {locale === 'ar' ? tag.nameAr : tag.nameEn}
                </button>
              );
            })}
          </div>
        </FormField>

        <FormField label={t('common.notes')}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </FormField>

        {duplicates.length > 0 && !editingCompany && (
          <div className="crm-inset" data-tone="warning">
            <div className="crm-row text-xs font-semibold text-[var(--warning-text)]" data-wrap="false">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('companies.duplicateWarning')}</span>
            </div>
            <ul className="space-y-[var(--space-1)] text-xs">
              {duplicates.map((dup) => (
                <li key={dup.id} className="flex items-center justify-between">
                  <span>{dup.nameAr || dup.nameEn}</span>
                  <span className="font-mono-tech text-[var(--muted-foreground)]">
                    {dup.phoneE164 || dup.regionLabel || '—'}
                  </span>
                </li>
              ))}
            </ul>
            <label className="crm-row text-xs pt-[var(--space-1)] cursor-pointer" data-wrap="false">
              <Checkbox
                checked={allowDuplicate}
                onCheckedChange={setAllowDuplicate}
              />
              <span>
                {locale === 'ar'
                  ? 'أؤكد أن هذه منشأة مختلفة'
                  : 'Confirm distinct company'}
              </span>
            </label>
          </div>
        )}

      </Form>
    </Dialog>
  );
}
