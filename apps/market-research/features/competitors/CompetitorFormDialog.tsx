'use client';
import { FormDialog } from '@aqar/ui/workspace';
import { useEffect, useState } from 'react';
import { fetchScopeOptions } from '@aqar/api-client';
import { treePaths } from '@aqar/ui/shell';
import { useI18n } from '@aqar/i18n';
import { Checkbox } from '@aqar/ui/choice';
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
  markets: savedMarkets = [],
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** The competitor to edit; leave out to add one. */
  competitor?: Competitor;
  onClose: () => void;
  /** The markets it works in when editing (BR-71); the form offers the whole market tree. */
  markets?: string[];
  onSubmit: (values: CompetitorFormValues, marketIds: string[]) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [competitorType, setCompetitorType] = useState<CompetitorType>('agency');
  const [classification, setClassification] = useState<CompetitorClassification>('direct');
  const [status, setStatus] = useState<'active' | 'watch'>('active');
  const [city, setCity] = useState('');
  const [website, setWebsite] = useState('');
  const [positioning, setPositioning] = useState('');
  const [notes, setNotes] = useState('');
  const [marketIds, setMarketIds] = useState<string[]>([]);
  const [marketOptions, setMarketOptions] = useState<Array<{ id: string; label: string }> | null>(null);
  const [marketsFailed, setMarketsFailed] = useState(false);
  // The saved markets as one value, so a new list with the same markets does not reset the form.
  const savedKey = savedMarkets.join('|');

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
    setMarketIds(savedKey ? savedKey.split('|') : []);
  }, [open, competitor, savedKey]);

  useEffect(() => {
    if (!open || !competitor || marketOptions) return;
    let live = true;
    fetchScopeOptions()
      .then((options) => {
        if (live) setMarketOptions(treePaths(options.markets, (node) => (locale === 'ar' ? node.nameAr : node.nameEn)));
      })
      .catch(() => {
        if (live) setMarketsFailed(true);
      });
    return () => {
      live = false;
    };
  }, [open, competitor, marketOptions, locale]);

  const sameMarkets =
    marketIds.length === savedMarkets.length && marketIds.every((marketId) => savedMarkets.includes(marketId));
  const toggleMarket = (marketId: string, on: boolean) =>
    setMarketIds((current) => (on ? [...current, marketId] : current.filter((entry) => entry !== marketId)));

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
  const unchanged = competitor
    ? Object.keys(competitorChanges(competitor, values).changes).length === 0 && sameMarkets
    : false;

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={competitor ? t('competitors.editCompetitor') : t('competitors.addCompetitor')}
      subtitle={competitor?.displayName}
      submitLabel={t('common.save')}
      submitDisabled={(!values.nameAr && !values.nameEn) || unchanged}
      onSubmit={() => onSubmit(values, marketIds)}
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
        <FormField label={t('competitors.fieldMarkets')} hint={t('competitors.fieldMarketsHint')}>
          {marketsFailed ? (
            <p role="alert" className="text-xs text-[var(--error-text)]">
              {t('competitors.marketsFailed')}
            </p>
          ) : (
            <div className="crm-stack max-h-48 overflow-y-auto">
              {(marketOptions ?? []).map((option) => (
                <Checkbox
                  key={option.id}
                  label={option.label}
                  checked={marketIds.includes(option.id)}
                  onChange={(event) => toggleMarket(option.id, event.target.checked)}
                />
              ))}
            </div>
          )}
        </FormField>
      )}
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
