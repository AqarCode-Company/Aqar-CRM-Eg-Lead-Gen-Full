import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Form } from '@aqar/ui/form';
import { Button, Card, CardTitle, FormField, Input, Select } from '@aqar/ui/primitives';
import { createRegion, setRegionDirection } from '../crm/crmService';
import type { Country, Region, RegionDirection, RegionLevel } from '../crm/types';

const LEVELS: RegionLevel[] = ['governorate', 'city', 'area'];
const DIRECTIONS: RegionDirection[] = ['north', 'east', 'south', 'west', 'center'];

interface RegionsPanelProps {
  ownerId: string;
  countries: Country[];
  regions: Region[];
  busy: boolean;
  /** Runs one change, reloads the reference data and says so. Resolves to whether it was saved. */
  run: (change: () => Promise<void>, saved: string) => Promise<boolean>;
}

/** Country, direction, governorate, city, then village or district. */
export function RegionsPanel({ ownerId, countries, regions, busy, run }: RegionsPanelProps) {
  const { t, locale } = useI18n();
  const [countryId, setCountryId] = useState(
    () => (countries.find((country) => regions.some((region) => region.countryId === country.id)) ?? countries[0])?.id ?? '',
  );
  const [level, setLevel] = useState<RegionLevel>('city');
  const [direction, setDirection] = useState<RegionDirection | ''>('');
  const [parentId, setParentId] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');

  const name = (row: { nameAr: string; nameEn: string }) => (locale === 'ar' ? row.nameAr : row.nameEn);
  const inCountry = regions.filter((region) => region.countryId === countryId);
  const governorates = inCountry.filter((region) => region.level === 'governorate');
  const parents = inCountry.filter((region) => region.level === (level === 'area' ? 'city' : 'governorate'));

  const directionOptions = (
    <>
      <option value="">{t('settings.places.noDirection')}</option>
      {DIRECTIONS.map((entry) => (
        <option key={entry} value={entry}>
          {t(`settings.places.directions.${entry}`)}
        </option>
      ))}
    </>
  );

  const renderRegion = (region: Region) => {
    const children = inCountry.filter((child) => child.parentId === region.id);
    return (
      <li key={region.id}>
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] py-[var(--space-2)]">
          <span>
            {region.nameAr} · {region.nameEn}
          </span>
          {region.level === 'governorate' ? (
            <Select
              aria-label={`${t('settings.places.direction')}: ${name(region)}`}
              value={region.direction ?? ''}
              disabled={busy}
              onChange={(e) =>
                void run(
                  () => setRegionDirection(ownerId, region.id, (e.target.value || null) as RegionDirection | null),
                  t('settings.places.moved'),
                )
              }
            >
              {directionOptions}
            </Select>
          ) : (
            <span className="text-[var(--muted-foreground)]">{t(`settings.places.levels.${region.level}`)}</span>
          )}
        </div>
        {children.length > 0 && (
          <ul className="border-s border-[var(--border)] ps-[var(--space-4)]">{children.map(renderRegion)}</ul>
        )}
      </li>
    );
  };

  return (
    <Card className="crm-panel">
      <CardTitle>{t('settings.places.title')}</CardTitle>
      <FormField label={t('companies.country')}>
        <Select
          value={countryId}
          onChange={(e) => {
            setCountryId(e.target.value);
            setParentId('');
          }}
        >
          {countries.map((country) => (
            <option key={country.id} value={country.id}>
              {name(country)}
            </option>
          ))}
        </Select>
      </FormField>
      {governorates.length === 0 && (
        <p className="text-xs text-[var(--muted-foreground)]">{t('settings.places.empty')}</p>
      )}
      <div className="max-h-96 overflow-y-auto text-xs" tabIndex={0} role="region" aria-label={t('settings.places.title')}>
        {[...DIRECTIONS, null].map((entry) => {
          const rows = governorates.filter((region) => (region.direction ?? null) === entry);
          if (rows.length === 0) return null;
          return (
            <section key={entry ?? 'none'}>
              <h3 className="font-semibold text-[var(--foreground)] pt-[var(--space-3)]">
                {entry ? t(`settings.places.directions.${entry}`) : t('settings.places.noDirection')} ({rows.length})
              </h3>
              <ul className="divide-y divide-[var(--border)]">{rows.map(renderRegion)}</ul>
            </section>
          );
        })}
      </div>

      <Form
        onSubmit={async (e) => {
          e.preventDefault();
          const saved = await run(
            () =>
              createRegion(ownerId, {
                countryId,
                parentId: level === 'governorate' ? null : parentId || null,
                level,
                direction: level === 'governorate' ? direction || null : null,
                nameAr,
                nameEn,
              }),
            t('settings.places.added'),
          );
          if (!saved) return;
          setNameAr('');
          setNameEn('');
        }}
        className="space-y-[var(--space-3)] pt-[var(--space-3)] border-t border-[var(--border)]"
      >
        <div className="crm-grid-2">
          <FormField label={t('settings.places.level')}>
            <Select
              value={level}
              onChange={(e) => {
                setLevel(e.target.value as RegionLevel);
                setParentId('');
              }}
            >
              {LEVELS.map((entry) => (
                <option key={entry} value={entry}>
                  {t(`settings.places.levels.${entry}`)}
                </option>
              ))}
            </Select>
          </FormField>
          {level === 'governorate' ? (
            <FormField label={t('settings.places.direction')}>
              <Select value={direction} onChange={(e) => setDirection(e.target.value as RegionDirection | '')}>
                {directionOptions}
              </Select>
            </FormField>
          ) : (
            <FormField label={t(`settings.places.levels.${level === 'area' ? 'city' : 'governorate'}`)} required>
              <Select value={parentId} onChange={(e) => setParentId(e.target.value)} required>
                <option value="">{t('settings.market.choose')}</option>
                {parents.map((region) => (
                  <option key={region.id} value={region.id}>
                    {name(region)}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
        </div>
        <div className="crm-grid-2">
          <FormField label={t('companies.nameAr')} required>
            <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} required />
          </FormField>
          <FormField label={t('companies.nameEn')} required>
            <Input dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required />
          </FormField>
        </div>
        <Button size="sm" type="submit" loading={busy}>
          <Plus className="w-4 h-4" />
          <span>{t('common.add')}</span>
        </Button>
      </Form>
    </Card>
  );
}
