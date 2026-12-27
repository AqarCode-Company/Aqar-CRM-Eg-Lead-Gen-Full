'use client';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@aqar/i18n';
import { formatDateOnly, formatNumber } from '../formatting';
import { StatusText } from '../Primitives';
import { placeTooltip } from '../Tooltip';
import { DEFAULT_APP_URLS } from './apps';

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

const OPEN_DELAY_MS = 320;
/** Long enough to cross the gap between the name and the card. */
const CLOSE_DELAY_MS = 180;
/** A client without a working site of its own is the first thing there is to offer. */
const WEAK_SITE = new Set(['none', 'ota_only', 'outdated']);
/** Closes the card that is showing, so two never overlap when the reader moves straight to the next name. */
let closeShowing: (() => void) | null = null;

/**
 * A client's name anywhere in the product: hovering it, or reaching it with the keyboard, shows a
 * summary, and following it opens the full record in the application that owns it.
 */
export function ClientName({ companyId, name, load, onOpen, className = '' }: ClientNameProps) {
  const { t, locale } = useI18n();
  const cardId = useId();
  const anchor = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<ClientSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const href = `${DEFAULT_APP_URLS['crm-sales']}/companies/${encodeURIComponent(companyId)}`;

  const later = useCallback((next: boolean, delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), delay);
  }, []);
  const close = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(false);
  }, []);
  useEffect(() => close, [close]);
  useEffect(() => {
    if (!open) return;
    closeShowing?.();
    closeShowing = close;
    return () => {
      if (closeShowing === close) closeShowing = null;
    };
  }, [open, close]);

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

  useLayoutEffect(() => {
    if (!open || !anchor.current || !card.current) return;
    const { offsetWidth: width, offsetHeight: height } = card.current;
    setPosition(
      placeTooltip(anchor.current.getBoundingClientRect(), { width, height }, 'bottom', {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }, [open, summary, failed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onScroll = (event: Event) => {
      if (!card.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', close);
    };
  }, [open, close]);

  const trigger = {
    ref: anchor,
    className,
    'aria-describedby': open ? cardId : undefined,
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') later(true, OPEN_DELAY_MS);
    },
    onPointerLeave: () => later(false, CLOSE_DELAY_MS),
    onPointerDown: close,
    onFocus: (event: FocusEvent) => {
      if (event.target.matches(':focus-visible')) later(true, 0);
    },
    onBlur: () => later(false, CLOSE_DELAY_MS),
  };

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
          <div
            ref={card}
            id={cardId}
            role="dialog"
            aria-label={t('clientCard.label').replace('{name}', name)}
            className="crm-stack fixed top-[var(--card-top)] left-[var(--card-left)] z-[var(--z-tooltip)] w-72 max-w-[calc(100vw-var(--space-4))] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--popover)] p-[var(--space-3)] text-start text-xs text-[var(--foreground)] shadow-[var(--shadow-popover)]"
            style={{ '--card-top': `${position?.top ?? 0}px`, '--card-left': `${position?.left ?? 0}px` } as CSSProperties}
            onPointerEnter={() => later(true, 0)}
            onPointerLeave={() => later(false, CLOSE_DELAY_MS)}
            onFocus={() => later(true, 0)}
            onBlur={() => later(false, CLOSE_DELAY_MS)}
            // The card hangs off a row or a board card, whose own press and drag must not hear it.
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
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
