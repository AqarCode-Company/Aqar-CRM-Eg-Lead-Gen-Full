'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@aqar/i18n';
import { formatDateOnly, formatNumber } from '../formatting';
import { StatusText } from '../Primitives';
import { DEFAULT_APP_URLS } from './apps';
import { useHoverCard } from './useHoverCard';

/** The summary of one client, as `fetchCompanyCard` of @aqar/api-client answers it. */
export interface ClientSummary {
  marketAr: string | null;
  marketEn: string | null;
  placeAr: string | null;
  placeEn: string | null;
  stageAr: string | null;
  stageEn: string | null;
  websiteStatus: string | null;
  phone: string | null;
  contactName: string | null;
  lastContactAt: string | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
  openDeals: number;
}

export interface ClientNameProps {
  companyId: string;
  name: string;
  /** Reads the summary, so this package stays free of the API client. */
  load: (companyId: string) => Promise<ClientSummary>;
  /** CRM & Sales opens the record with its own router. Any other application follows the link. */
  onOpen?: (companyId: string) => void;
  className?: string;
}

/** A client without a working site of its own is the first thing there is to offer. */
const WEAK_SITE = new Set(['none', 'ota_only', 'outdated']);

/**
 * A client's name anywhere in the product: hovering it, or reaching it with the keyboard, shows a
 * summary, and following it opens the full record in the application that owns it.
 */
export function ClientName({ companyId, name, load, onOpen, className = '' }: ClientNameProps) {
  const { t, locale } = useI18n();
  const [summary, setSummary] = useState<ClientSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const { open, close, trigger: hover, cardProps } = useHoverCard(failed ? 'failed' : summary);
  const href = `${DEFAULT_APP_URLS['crm-sales']}/companies/${encodeURIComponent(companyId)}`;

  // Read again each time it opens: the last answer stays on screen until the new one lands.
  useEffect(() => {
    if (!open) return;
    let current = true;
    setFailed(false);
    load(companyId).then(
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
  }, [open, companyId, load]);

  const trigger = { ...hover, className };

  const facts = summary
    ? ([
        [t('scope.market'), locale === 'ar' ? summary.marketAr : summary.marketEn],
        [t('clientCard.place'), locale === 'ar' ? summary.placeAr : summary.placeEn],
        [
          t('companies.websiteStatus'),
          summary.websiteStatus && (
            <StatusText tone={WEAK_SITE.has(summary.websiteStatus) ? 'warning' : 'neutral'}>
              {t(`companies.websiteStatuses.${summary.websiteStatus}`)}
            </StatusText>
          ),
        ],
        [t('clientCard.contact'), summary.contactName],
        [
          t('companies.phone'),
          summary.phone && (
            <a href={`tel:${summary.phone.replace(/[^\d+]/g, '')}`} className="hover:underline">
              <bdi dir="ltr">{summary.phone}</bdi>
            </a>
          ),
        ],
        [
          t('companies.lastContact'),
          summary.lastContactAt ? formatDateOnly(new Date(summary.lastContactAt), locale) : t('clientCard.never'),
        ],
        [
          t('companies.nextAction'),
          summary.nextAction && (
            <>
              <bdi>{summary.nextAction}</bdi>
              {summary.nextActionDueAt && (
                <>
                  {' · '}
                  <bdi>{formatDateOnly(new Date(summary.nextActionDueAt), locale)}</bdi>
                </>
              )}
            </>
          ),
        ],
        [t('clientCard.openDeals'), summary.openDeals ? formatNumber(summary.openDeals) : null],
      ] as const)
    : [];
  const stage = summary && (locale === 'ar' ? summary.stageAr : summary.stageEn);

  return (
    <>
      {onOpen ? (
        <button {...trigger} type="button" onClick={() => onOpen(companyId)}>
          {name}
        </button>
      ) : (
        <a {...trigger} href={href}>
          {name}
        </a>
      )}
      {open &&
        createPortal(
          <div {...cardProps} aria-label={t('clientCard.label').replace('{name}', name)}>
            <div className="flex items-start justify-between gap-[var(--space-2)]">
              <span className="min-w-0 break-words text-sm font-semibold" dir="auto">
                {name}
              </span>
              {stage && <StatusText tone="info">{stage}</StatusText>}
            </div>
            {!summary && !failed && <p className="text-[var(--muted-foreground)]">{t('clientCard.loading')}</p>}
            {failed && <p role="alert">{t('clientCard.failed')}</p>}
            {facts.some(([, value]) => value) && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-[var(--space-3)] gap-y-[var(--space-1)]">
                {facts.map(
                  ([label, value]) =>
                    value && (
                      <div key={label} className="contents">
                        <dt className="text-[var(--muted-foreground)]">{label}</dt>
                        <dd className="min-w-0 break-words">{value}</dd>
                      </div>
                    ),
                )}
              </dl>
            )}
            <a
              href={href}
              className="font-medium text-[var(--accent-text)] hover:underline"
              onClick={(event) => {
                // A new tab is still a new tab.
                if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                close();
                onOpen(companyId);
              }}
            >
              {t('clientCard.open')}
            </a>
          </div>,
          document.body,
        )}
    </>
  );
}
