'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@aqar/i18n';
import { formatDateOnly, formatNumber } from '../formatting';
import { StatusText } from '../Primitives';
import { DEFAULT_APP_URLS } from './apps';
import { useHoverCard } from './useHoverCard';

export type RecordKind = 'proposal' | 'project' | 'competitor' | 'idea';

/** The summary of one record, as `fetchRecordCard` of @aqar/api-client answers it. */
export interface RecordSummary {
  status: string | null;
  facts: { field: string; value: string | number; type: 'text' | 'money' | 'count' | 'date' }[];
}

export interface RecordNameProps {
  kind: RecordKind;
  id: string;
  name: string;
  /** Reads the summary, so this package stays free of the API client. */
  load: (kind: RecordKind, id: string) => Promise<RecordSummary>;
  className?: string;
}

/** Where each kind of record is opened: the application that owns it. */
export function recordHref(kind: RecordKind, id: string): string {
  const key = encodeURIComponent(id);
  switch (kind) {
    case 'proposal':
      return `${DEFAULT_APP_URLS['commercial-hub']}/proposals?proposal=${key}`;
    case 'project':
      return `${DEFAULT_APP_URLS['delivery-success']}/projects?project=${key}`;
    case 'competitor':
      return `${DEFAULT_APP_URLS['market-research']}/competitors/${key}`;
    case 'idea':
      return `${DEFAULT_APP_URLS['venture-studio']}/ideas/${key}`;
  }
}

const TONE: Record<string, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  accepted: 'success',
  delivered: 'success',
  validated: 'success',
  issued: 'info',
  in_progress: 'info',
  active: 'info',
  blocked: 'warning',
  watch: 'warning',
  declined: 'error',
  rejected: 'error',
};

/**
 * The name of a proposal, a delivery project, a competitor or an idea outside its own screen (BR-63):
 * hovering it, or reaching it with the keyboard, shows its summary, and following it opens the record
 * in the application that owns it. A client's name uses `ClientName`, which behaves the same way.
 */
export function RecordName({ kind, id, name, load, className = '' }: RecordNameProps) {
  const { t, locale } = useI18n();
  const [summary, setSummary] = useState<RecordSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const { open, trigger, cardProps } = useHoverCard(failed ? 'failed' : summary);
  const href = recordHref(kind, id);

  // Read again each time it opens: the last answer stays on screen until the new one lands.
  useEffect(() => {
    if (!open) return;
    let current = true;
    setFailed(false);
    load(kind, id).then(
      (next) => {
        if (current) setSummary(next);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [open, kind, id, load]);

  const show = (fact: RecordSummary['facts'][number]) => {
    if (fact.type === 'money') return `${formatNumber(Number(fact.value))} ${t('recordCard.egp')}`;
    if (fact.type === 'count') return formatNumber(Number(fact.value));
    if (fact.type === 'date') return formatDateOnly(new Date(`${fact.value}T00:00:00`), locale);
    if (fact.field === 'health') return t(`recordCard.health.${fact.value}`);
    return <bdi>{fact.value}</bdi>;
  };

  return (
    <>
      <a {...trigger} href={href} className={className}>
        {name}
      </a>
      {open &&
        createPortal(
          <div {...cardProps} aria-label={t('recordCard.label').replace('{name}', name)}>
            <div className="flex items-start justify-between gap-[var(--space-2)]">
              <span className="min-w-0 break-words text-sm font-semibold" dir="auto">
                {name}
              </span>
              {summary?.status && (
                <StatusText tone={TONE[summary.status] ?? 'neutral'}>
                  {t(`recordCard.status.${kind}.${summary.status}`)}
                </StatusText>
              )}
            </div>
            {!summary && !failed && <p className="text-[var(--muted-foreground)]">{t('recordCard.loading')}</p>}
            {failed && <p role="alert">{t('recordCard.failed')}</p>}
            {summary && summary.facts.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-[var(--space-3)] gap-y-[var(--space-1)]">
                {summary.facts.map((fact) => (
                  <div key={fact.field} className="contents">
                    <dt className="text-[var(--muted-foreground)]">{t(`recordCard.fields.${fact.field}`)}</dt>
                    <dd className="min-w-0 break-words">{show(fact)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <a href={href} className="font-medium text-[var(--accent-text)] hover:underline">
              {t(`recordCard.open.${kind}`)}
            </a>
          </div>,
          document.body,
        )}
    </>
  );
}
