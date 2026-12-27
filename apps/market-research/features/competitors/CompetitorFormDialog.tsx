'use client';
import { FormDialog } from '@aqar/ui/workspace';
import { useEffect, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import type { Competitor, CompetitorClassification, CompetitorType } from './types';

/** What the form edits. Every field is sent, so a cleared field is saved as cleared. */
export interface CompetitorFormValues {
  nameAr: string | null;
  nameEn: string | null;
  competitorType: CompetitorType;
  classification: CompetitorClassification;
  status: 'active' | 'watch';
  city: string | null;
  website: string | null;
  positioning: string | null;
  notes: string | null;
}

const blank = (value: string) => value.trim() || null;

/** The fields of a competitor that changed, with their values before, for the audit record. */
export function competitorChanges(
  before: Competitor,
  after: CompetitorFormValues,
): { changes: Partial<CompetitorFormValues>; previous: Record<string, unknown> } {
  const changes: Partial<CompetitorFormValues> = {};
  const previous: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof CompetitorFormValues)[]) {
    if ((before[key] ?? null) === after[key]) continue;
    (changes as Record<string, unknown>)[key] = after[key];
    previous[key] = before[key] ?? null;
  }
  return { changes, previous };
}

/**
 * Add a competitor, or correct one already recorded. Editing also sets how close a competitor it is
 * and whether it is only watched; archiving stays on the directory, behind its own confirmation.
 */
export function CompetitorFormDialog({
  open,
  competitor,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** The competitor to edit; leave out to add one. */
  competitor?: Competitor;
  onClose: () => void;
  onSubmit: (values: CompetitorFormValues) => Promise<void>;
}) {
  const { t } = useI18n();
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [competitorType, setCompetitorType] = useState<CompetitorType>('agency');
  const [classification, setClassification] = useState<CompetitorClassification>('direct');
  const [status, setStatus] = useState<'active' | 'watch'>('active');
  const [city, setCity] = useState('');
  const [website, setWebsite] = useState('');
  const [positioning, setPositioning] = useState('');
  const [notes, setNotes] = useState('');

  // Each opening starts from the record as it is now, so a cancelled edit leaves nothing behind.
  useEffect(() => {
    if (!open) return;
    setNameAr(competitor?.nameAr ?? '');
    setNameEn(competitor?.nameEn ?? '');
    setCompetitorType(competitor?.competitorType ?? 'agency');
    setClassification(competitor?.classification ?? 'direct');
    setStatus(competitor?.status === 'watch' ? 'watch' : 'active');
    setCity(competitor?.city ?? '');
    setWebsite(competitor?.website ?? '');
    setPositioning(competitor?.positioning ?? '');
    setNotes(competitor?.notes ?? '');
  }, [open, competitor]);

  const values: CompetitorFormValues = {
    nameAr: blank(nameAr),
    nameEn: blank(nameEn),
    competitorType,
    classification,
    status,
    city: blank(city),
    website: blank(website),
    positioning: blank(positioning),
    notes: blank(notes),
  };
  const unchanged = competitor ? Object.keys(competitorChanges(competitor, values).changes).length === 0 : false;

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={competitor ? t('competitors.editCompetitor') : t('competitors.addCompetitor')}
      subtitle={competitor?.displayName}
      submitLabel={t('common.save')}
      submitDisabled={(!values.nameAr && !values.nameEn) || unchanged}
      onSubmit={() => onSubmit(values)}
    >
      <FormField label={t('competitors.fieldNameAr')} required>
        <Input value={nameAr} onChange={(event) => setNameAr(event.target.value)} />
      </FormField>
      <FormField label={t('competitors.fieldNameEn')}>
        <Input dir="ltr" value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
      </FormField>
      <FormField label={t('competitors.fieldType')}>
        <Select value={competitorType} onChange={(event) => setCompetitorType(event.target.value as CompetitorType)}>
          <option value="agency">{t('competitors.typeAgency')}</option>
          <option value="saas_local">{t('competitors.typeSaasLocal')}</option>
          <option value="saas_foreign">{t('competitors.typeSaasForeign')}</option>
          <option value="freelancer">{t('competitors.typeFreelancer')}</option>
          <option value="reseller">{t('competitors.typeReseller')}</option>
          <option value="other">{t('competitors.typeOther')}</option>
        </Select>
      </FormField>
      {competitor && (
        <>
          <FormField label={t('competitors.classificationLabel')}>
            <Select
              value={classification}
              onChange={(event) => setClassification(event.target.value as CompetitorClassification)}
            >
              <option value="direct">{t('competitors.classDirect')}</option>
              <option value="indirect">{t('competitors.classIndirect')}</option>
              <option value="substitute">{t('competitors.classSubstitute')}</option>
            </Select>
          </FormField>
          <FormField label={t('competitors.fieldStatus')}>
            <Select value={status} onChange={(event) => setStatus(event.target.value as 'active' | 'watch')}>
              <option value="active">{t('competitors.statusActive')}</option>
              <option value="watch">{t('competitors.statusWatch')}</option>
            </Select>
          </FormField>
        </>
      )}
      <FormField label={t('competitors.fieldCity')}>
        <Input value={city} onChange={(event) => setCity(event.target.value)} />
      </FormField>
      <FormField label={t('competitors.fieldWebsite')}>
        <Input dir="ltr" value={website} onChange={(event) => setWebsite(event.target.value)} />
      </FormField>
      {competitor && (
        <FormField label={t('competitors.fieldPositioning')}>
          <Textarea rows={2} value={positioning} onChange={(event) => setPositioning(event.target.value)} />
        </FormField>
      )}
      <FormField label={t('competitors.fieldNotes')}>
        <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}
