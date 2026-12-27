'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Button, Dialog, ErrorState, FormField, LoadingState, Select } from '../Primitives';
import { setScope, useScope, type Scope } from './scope';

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

/**
 * The header's market and place: what the reader is studying, on every screen of every application.
 *
 * It opens a dialog rather than a menu because the place is up to five choices deep, and nothing is
 * applied until the reader says so: each change would otherwise reload the list behind it. `load` is
 * null while the session resolves, and the list is asked for once there is an account to ask for.
 */
export function ShellScope({ load }: { load: (() => Promise<ScopeOptions>) | null }) {
  const { t, locale } = useI18n();
  const scope = useScope();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ScopeOptions | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Scope>(scope);
  const wanted = open || scope.market !== '' || scope.place !== '';

  useEffect(() => {
    if (!load || !wanted || options || failed) return;
    let active = true;
    load().then(
      (next) => {
        if (active) setOptions(next);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [wanted, options, failed, load]);

  const name = (node: ScopeNode) => (locale === 'ar' ? node.nameAr : node.nameEn);
  const named = (nodes: ScopeNode[] | undefined, id: string | undefined) => {
    const node = nodes?.find((entry) => entry.id === id);
    return node ? name(node) : '';
  };

  const shown = options ? placeParts(scope.place, options) : null;
  const marketLabel = named(options?.markets, scope.market);
  const placeLabel = shown
    ? named(options?.regions, shown.regions.at(-1)) ||
      [shown.direction && t(`scope.directions.${shown.direction}`), named(options?.countries, shown.country)].filter(Boolean).join(' · ')
    : '';
  const label = [marketLabel, placeLabel].filter(Boolean).join(' · ') || t('scope.everything');

  const parts = options ? placeParts(draft.place, options) : null;
  const setPlace = (place: string) => setDraft((last) => ({ ...last, place }));

  /** One picker per level of the region tree: the next appears once the one above it is chosen. */
  const regionPickers = () => {
    if (!options || !parts?.country) return null;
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

  const apply = (next: Scope) => {
    setScope(next);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDraft(scope);
          setFailed(false);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t('scope.title')}: ${label}`}
        data-shell-control="scope"
        className={`flex h-8 max-w-48 items-center gap-2 rounded-xl border px-2 text-xs transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] ${
          scope.market || scope.place
            ? 'border-[color-mix(in_oklab,var(--primary)_40%,transparent)] text-[var(--accent-text-strong)]'
            : 'border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)]'
        }`}
      >
        <Compass className="size-4 shrink-0" />
        <span className="hidden truncate md:inline">{label}</span>
      </button>

      {/* The header blurs what is behind it, which would make it the box a fixed dialog is placed in. */}
      {open
        ? createPortal(
            <Dialog
              open={open}
              onClose={() => setOpen(false)}
              title={t('scope.title')}
              subtitle={t('scope.subtitle')}
              closeLabel={t('common.close')}
              footer={
                <div className="crm-row" data-wrap="false" data-justify="end">
                  <Button variant="secondary" onClick={() => apply({ market: '', place: '' })}>
                    {t('scope.clear')}
                  </Button>
                  <Button onClick={() => apply(draft)} disabled={!options}>
                    {t('scope.apply')}
                  </Button>
                </div>
              }
            >
              {options && parts ? (
                <div className="space-y-[var(--space-3)]">
                  <FormField label={t('scope.market')}>
                    <Select value={draft.market} onChange={(event) => setDraft((last) => ({ ...last, market: event.target.value }))}>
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
              ) : failed ? (
                <ErrorState message={t('scope.failed')} onRetry={() => setFailed(false)} />
              ) : (
                <LoadingState rows={3} />
              )}
            </Dialog>,
            document.body,
          )
        : null}
    </>
  );
}
