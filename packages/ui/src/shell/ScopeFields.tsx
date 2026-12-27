'use client';
import { useI18n } from '@aqar/i18n';
import { FormField, Select } from '../Primitives';
import type { Scope } from './scope';

/** One row of a tree the reader can stand on. */
export interface ScopeNode {
  id: string;
  nameAr: string;
  nameEn: string;
  parentId: string | null;
}

export interface ScopeOptions {
  /** Businesses, niches and types. */
  markets: ScopeNode[];
  countries: ScopeNode[];
  /** Governorates, cities and areas. */
  regions: Array<ScopeNode & { countryId: string; direction: string | null }>;
}

const DIRECTIONS = ['north', 'east', 'south', 'west', 'center'];

/** The place string taken apart into what each of the pickers shows. */
export function placeParts(place: string, options: ScopeOptions): { country: string; direction: string; regions: string[] } {
  const cut = place.lastIndexOf(':');
  if (cut > 0 && DIRECTIONS.includes(place.slice(cut + 1))) {
    return { country: place.slice(0, cut), direction: place.slice(cut + 1), regions: [] };
  }
  const chain: string[] = [];
  let region = options.regions.find((entry) => entry.id === place);
  const country = region?.countryId ?? place;
  const direction = () => options.regions.find((entry) => entry.id === chain[0])?.direction ?? '';
  while (region && !chain.includes(region.id)) {
    chain.unshift(region.id);
    const parentId: string | null = region.parentId;
    region = options.regions.find((entry) => entry.id === parentId);
  }
  return { country, direction: direction(), regions: chain };
}

/** Every row after its parent, named by the whole path to it. */
export function treePaths(nodes: ScopeNode[], name: (node: ScopeNode) => string): Array<{ id: string; label: string }> {
  const known = new Set(nodes.map((node) => node.id));
  const walk = (parentId: string | null, path: string): Array<{ id: string; label: string }> =>
    nodes
      .filter((node) => (parentId === null ? !node.parentId || !known.has(node.parentId) : node.parentId === parentId))
      .flatMap((node) => {
        const label = path ? `${path} › ${name(node)}` : name(node);
        return [{ id: node.id, label }, ...walk(node.id, label)];
      });
  return walk(null, '');
}

/** The market and place pickers: the header's own, and those of any record that stores the same choice. */
export function ScopeFields({ options, value, onChange }: { options: ScopeOptions; value: Scope; onChange: (next: Scope) => void }) {
  const { t, locale } = useI18n();
  const name = (node: ScopeNode) => (locale === 'ar' ? node.nameAr : node.nameEn);
  const parts = placeParts(value.place, options);
  const setPlace = (place: string) => onChange({ ...value, place });

  /** One picker per level of the region tree: the next appears once the one above it is chosen. */
  const regionPickers = () => {
    if (!parts.country) return null;
    return ['governorate', 'city', 'area'].map((level, depth) => {
      const parentId = depth === 0 ? null : parts.regions[depth - 1];
      if (parentId === undefined) return null;
      const rows = options.regions.filter(
        (region) =>
          region.countryId === parts.country &&
          region.parentId === parentId &&
          (depth > 0 || !parts.direction || region.direction === parts.direction),
      );
      if (rows.length === 0) return null;
      const above = depth === 0 ? (parts.direction ? `${parts.country}:${parts.direction}` : parts.country) : String(parentId);
      return (
        <FormField key={level} label={t(`scope.levels.${level}`)}>
          <Select value={parts.regions[depth] ?? ''} onChange={(event) => setPlace(event.target.value || above)}>
            <option value="">{t('scope.all')}</option>
            {rows.map((region) => (
              <option key={region.id} value={region.id}>
                {name(region)}
              </option>
            ))}
          </Select>
        </FormField>
      );
    });
  };

  return (
    <div className="space-y-[var(--space-3)]">
      <FormField label={t('scope.market')}>
        <Select value={value.market} onChange={(event) => onChange({ ...value, market: event.target.value })}>
          <option value="">{t('scope.all')}</option>
          {treePaths(options.markets, name).map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="crm-grid-2">
        <FormField label={t('scope.country')}>
          <Select value={parts.country} onChange={(event) => setPlace(event.target.value)}>
            <option value="">{t('scope.all')}</option>
            {options.countries.map((country) => (
              <option key={country.id} value={country.id}>
                {name(country)}
              </option>
            ))}
          </Select>
        </FormField>
        {parts.country ? (
          <FormField label={t('scope.direction')}>
            <Select
              value={parts.direction}
              onChange={(event) => setPlace(event.target.value ? `${parts.country}:${event.target.value}` : parts.country)}
            >
              <option value="">{t('scope.all')}</option>
              {DIRECTIONS.map((direction) => (
                <option key={direction} value={direction}>
                  {t(`scope.directions.${direction}`)}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
        {regionPickers()}
      </div>
    </div>
  );
}
