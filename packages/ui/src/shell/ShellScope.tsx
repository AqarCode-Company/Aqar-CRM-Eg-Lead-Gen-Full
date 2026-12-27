'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Button, Dialog, ErrorState, LoadingState } from '../Primitives';
import { setScope, useScope, type Scope } from './scope';
import { ScopeFields, placeParts, type ScopeNode, type ScopeOptions } from './ScopeFields';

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
        className={`flex h-8 max-w-48 xl:max-w-80 items-center gap-2 rounded-xl border px-2 text-xs transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] ${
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
              {options ? (
                <ScopeFields options={options} value={draft} onChange={setDraft} />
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
