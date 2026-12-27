'use client';
import { useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { ValidationAppError } from '@aqar/shared-utils';
import { FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { FormDialog } from '@aqar/ui/workspace';
import { addPricingObservation } from './competitorService';

const PERIODS = [
  ['one_time', 'competitors.billingOneTime'],
  ['monthly', 'competitors.billingMonthly'],
  ['quarterly', 'competitors.billingQuarterly'],
  ['yearly', 'competitors.billingYearly'],
  ['per_booking', 'competitors.billingPerBooking'],
] as const;

/**
 * Record what a competitor charges today. Each price is a new row with its date, so an older one
 * stays readable next to it. It counts as verified only when it links to the page it was read on.
 */
export function PriceDialog({
  ownerId,
  competitorId,
  actorLabel,
  onClose,
  onSaved,
}: {
  ownerId: string;
  competitorId: string;
  actorLabel: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [packageName, setPackageName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [currency, setCurrency] = useState('EGP');
  const [period, setPeriod] = useState<string>('one_time');
  const [source, setSource] = useState('');
  const [conditions, setConditions] = useState('');

  // Already in the reader's language, so both sides of the error carry the same sentence.
  const refuse = (key: string) => new ValidationAppError(t(key), t(key));

  const save = async () => {
    const amountMin = Number(from);
    const amountMax = to.trim() ? Number(to) : null;
    if (!(amountMin > 0) || !Number.isFinite(amountMin) || (amountMax !== null && !(amountMax >= amountMin && Number.isFinite(amountMax)))) {
      throw refuse('competitors.priceInvalid');
    }
    const sourceUrl = source.trim();
    if (sourceUrl && !/^https?:\/\/[^\s]+$/i.test(sourceUrl)) throw refuse('competitors.priceSourceInvalid');
    await addPricingObservation(
      ownerId,
      competitorId,
      {
        packageName: packageName.trim() || null,
        amountMin,
        amountMax,
        currency,
        billingPeriod: period,
        conditions: conditions.trim() || null,
        sourceUrl: sourceUrl || null,
        verificationStatus: sourceUrl ? 'verified' : 'unverified',
      },
      actorLabel,
    );
    onSaved();
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={t('competitors.recordPrice')}
      subtitle={t('competitors.recordPriceNote')}
      submitLabel={t('common.save')}
      submitDisabled={!from.trim()}
      onSubmit={save}
    >
      <FormField label={t('competitors.pricePackage')}>
        <Input value={packageName} maxLength={160} onChange={(event) => setPackageName(event.target.value)} />
      </FormField>
      <div className="crm-grid-2">
        <FormField label={t('competitors.priceFrom')} required>
          <Input dir="ltr" inputMode="decimal" value={from} onChange={(event) => setFrom(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.priceTo')}>
          <Input dir="ltr" inputMode="decimal" value={to} onChange={(event) => setTo(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.priceCurrency')}>
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {['EGP', 'USD', 'EUR', 'SAR', 'AED'].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={t('competitors.pricePeriod')}>
          <Select value={period} onChange={(event) => setPeriod(event.target.value)}>
            {PERIODS.map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <FormField label={t('competitors.priceSource')}>
        <Input dir="ltr" type="url" value={source} onChange={(event) => setSource(event.target.value)} />
      </FormField>
      <FormField label={t('competitors.priceConditions')}>
        <Textarea rows={3} value={conditions} onChange={(event) => setConditions(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}
