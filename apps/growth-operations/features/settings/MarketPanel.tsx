import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Form } from '@aqar/ui/form';
import { Button, Card, CardTitle, FormField, Input, Select } from '@aqar/ui/primitives';
import { createSector, setMarketParent } from '../crm/crmService';
import type { MarketEntry, MarketLevel } from '../crm/types';

const LEVELS: MarketLevel[] = ['business', 'niche', 'type'];
const PARENT_LEVEL: Record<MarketLevel, MarketLevel | null> = { business: null, niche: 'business', type: 'niche' };

interface MarketPanelProps {
  ownerId: string;
  markets: MarketEntry[];
  busy: boolean;
  /** Runs one change, reloads the reference data and says so. Resolves to whether it was saved. */
  run: (change: () => Promise<void>, saved: string) => Promise<boolean>;
}

/** Business, then niche, then type: the tree every research, company and price hangs on. */
export function MarketPanel({ ownerId, markets, busy, run }: MarketPanelProps) {
  const { t, locale } = useI18n();
  const [level, setLevel] = useState<MarketLevel>('type');
  const [parentId, setParentId] = useState('');
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');

  const name = (entry: MarketEntry) => (locale === 'ar' ? entry.nameAr : entry.nameEn);
  const parentLevel = PARENT_LEVEL[level];
  const known = new Set(markets.map((entry) => entry.id));
  const roots = markets.filter((entry) => !entry.parentId || !known.has(entry.parentId));
  const placed = roots.filter((entry) => entry.level === 'business');
  const loose = roots.filter((entry) => entry.level !== 'business');

  const parentOptions = (childLevel: MarketLevel) =>
    markets
      .filter((entry) => entry.isActive && entry.level === PARENT_LEVEL[childLevel])
      .map((entry) => (
        <option key={entry.id} value={entry.id}>
          {name(entry)}
        </option>
      ));

  const renderEntry = (entry: MarketEntry) => {
    const children = markets.filter((child) => child.parentId === entry.id);
    return (
      <li key={entry.id}>
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] py-[var(--space-2)]">
          <div>
            <span className="font-medium text-[var(--foreground)]">{entry.nameAr}</span>
            <span className="text-[var(--muted-foreground)]"> · {entry.nameEn}</span>
            <span className="ms-[var(--space-2)] text-[var(--muted-foreground)]">
              {t(`settings.market.levels.${entry.level}`)}
            </span>
          </div>
          {entry.level !== 'business' && (
            <Select
              aria-label={`${t(`settings.market.parents.${entry.level}`)}: ${name(entry)}`}
              value={entry.parentId ?? ''}
              disabled={busy}
              onChange={(e) =>
                void run(() => setMarketParent(ownerId, entry.id, e.target.value || null), t('settings.market.moved'))
              }
            >
              {entry.level === 'type' && <option value="">{t('settings.market.unplaced')}</option>}
              {parentOptions(entry.level)}
            </Select>
          )}
        </div>
        {children.length > 0 && (
          <ul className="border-s border-[var(--border)] ps-[var(--space-4)]">{children.map(renderEntry)}</ul>
        )}
      </li>
    );
  };

  return (
    <div className="crm-grid-2">
      <Card className="crm-panel">
        <CardTitle>{t('settings.tabs.sectors')}</CardTitle>
        <ul className="divide-y divide-[var(--border)] text-xs">{placed.map(renderEntry)}</ul>
        {loose.length > 0 && (
          <>
            <p className="text-xs text-[var(--muted-foreground)]">{t('settings.market.unplacedHint')}</p>
            <ul className="divide-y divide-[var(--border)] text-xs">{loose.map(renderEntry)}</ul>
          </>
        )}
      </Card>

      <Card className="crm-panel">
        <CardTitle>{t('common.add')}</CardTitle>
        <Form
          onSubmit={async (e) => {
            e.preventDefault();
            const saved = await run(
              () =>
                createSector(ownerId, {
                  level,
                  parentId: parentLevel ? parentId || null : null,
                  code: code.trim().toLowerCase(),
                  nameAr,
                  nameEn,
                  sortOrder: markets.length + 1,
                }),
              t('settings.market.added'),
            );
            if (!saved) return;
            setCode('');
            setNameAr('');
            setNameEn('');
          }}
          className="space-y-[var(--space-3)]"
        >
          <FormField label={t('settings.market.level')}>
            <Select
              value={level}
              onChange={(e) => {
                setLevel(e.target.value as MarketLevel);
                setParentId('');
              }}
            >
              {LEVELS.map((entry) => (
                <option key={entry} value={entry}>
                  {t(`settings.market.levels.${entry}`)}
                </option>
              ))}
            </Select>
          </FormField>
          {parentLevel && (
            <FormField label={t(`settings.market.parents.${level}`)} required={level === 'niche'}>
              <Select value={parentId} onChange={(e) => setParentId(e.target.value)} required={level === 'niche'}>
                <option value="">{level === 'niche' ? t('settings.market.choose') : t('settings.market.unplaced')}</option>
                {parentOptions(level)}
              </Select>
            </FormField>
          )}
          <FormField label={t('settings.market.code')} required>
            <Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} required />
          </FormField>
          <FormField label={t('companies.nameAr')} required>
            <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} required />
          </FormField>
          <FormField label={t('companies.nameEn')} required>
            <Input dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required />
          </FormField>
          <Button size="sm" type="submit" loading={busy}>
            <Plus className="w-4 h-4" />
            <span>{t('common.add')}</span>
          </Button>
        </Form>
      </Card>
    </div>
  );
}
