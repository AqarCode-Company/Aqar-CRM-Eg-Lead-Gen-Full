'use client';
import { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Tooltip } from '../Tooltip';

/** One due follow-up, as the panel lists it. The host maps its own records onto this. */
export interface ShellNotificationItem {
  id: string;
  summary: string;
  companyName?: string | null;
  dueAt?: Date | null;
}

/** What the bell counts and the panel lists. A host with no data source passes nothing. */
export interface ShellNotificationSnapshot {
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  items: ShellNotificationItem[];
}

/**
 * The reminders bell and its panel.
 *
 * The legacy shell owned this markup and its fetching together (its header actions, lines 248-353);
 * the panel is the same one - three counts, the loading, error and empty states, the list, the
 * view-all row, Escape to close - with the data passed in. The fetch stays with the host, because
 * only the host knows where its reminders come from; a host that has no such source passes nothing
 * and renders no bell, which is why six of the seven applications have none yet.
 */
export function ShellNotifications({
  snapshot,
  loading,
  error,
  onViewAll,
  identity,
}: {
  snapshot: ShellNotificationSnapshot | null;
  loading: boolean;
  error: boolean;
  onViewAll: () => void;
  /** Who the reminders belong to, shown under the panel's title. */
  identity?: string;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const count =
    (snapshot?.overdueCount ?? 0) + (snapshot?.dueTodayCount ?? 0) + (snapshot?.upcomingCount ?? 0);

  // A notifications panel is a non-modal popover, not a dialog: people glance at it while they work
  // and expect to keep their place. So focus does not move into it, Tab is not trapped, Escape and a
  // click outside close it, and closing puts focus back on the bell that opened it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        openerRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || openerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const dateFormat = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  return (
    <div className="relative">
      <Tooltip label={t('app.notifications')}>
        <button
          ref={openerRef}
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-label={`${t('app.notifications')}: ${count}`}
          aria-expanded={open}
          aria-controls="crm-notifications-panel"
          data-shell-control="notifications"
          className="relative grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
        >
          <Bell className="size-4" />
          {count > 0 && (
            <span
              aria-live="polite"
              className="absolute -end-1 -top-1 min-w-4 rounded-full bg-[var(--error)] px-1 text-center font-mono-tech text-3xs text-white"
            >
              {count > 99 ? '99+' : count}
            </span>
          )}
        </button>
      </Tooltip>
      {open && (
        <div
          ref={panelRef}
          id="crm-notifications-panel"
          role="region"
          aria-label={t('app.notificationsTitle')}
          className="absolute end-0 top-full z-[var(--z-menu)] mt-2 w-[var(--menu-width)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-3">
            <div>
              <div className="text-sm font-semibold text-[var(--foreground)]">{t('app.notificationsTitle')}</div>
              {identity ? <div className="text-3xs text-[var(--muted-foreground)]">{identity}</div> : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openerRef.current?.focus();
              }}
              aria-label={t('app.closeNotifications')}
              className="grid size-8 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--surface-secondary)]"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 border-b border-[var(--border)] p-2">
            <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
              <div className="font-mono-tech text-base font-semibold text-[var(--error-text)]">
                {snapshot?.overdueCount ?? 0}
              </div>
              <div className="text-3xs text-[var(--muted-foreground)]">{t('app.overdue')}</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
              <div className="font-mono-tech text-base font-semibold text-[var(--foreground)]">
                {snapshot?.dueTodayCount ?? 0}
              </div>
              <div className="text-3xs text-[var(--muted-foreground)]">{t('app.dueToday')}</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
              <div className="font-mono-tech text-base font-semibold text-[var(--foreground)]">
                {snapshot?.upcomingCount ?? 0}
              </div>
              <div className="text-3xs text-[var(--muted-foreground)]">{t('app.upcoming')}</div>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto p-2">
            {loading ? (
              <div role="status" className="px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
                {t('common.loading')}
              </div>
            ) : error ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--error-text)]">
                {t('app.notificationsError')}
              </div>
            ) : (snapshot?.items.length ?? 0) === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
                {t('app.notificationsEmpty')}
              </div>
            ) : (
              snapshot?.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onViewAll();
                  }}
                  className="flex w-full items-start gap-2 rounded-xl px-3 py-2 text-start transition-colors hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--warning)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-[var(--foreground)]">
                      {item.summary}
                    </span>
                    {item.companyName ? (
                      <span className="block truncate text-3xs text-[var(--muted-foreground)]">
                        {item.companyName}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 font-mono-tech text-3xs text-[var(--muted-foreground)]">
                    {item.dueAt ? dateFormat.format(item.dueAt) : ''}
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="border-t border-[var(--border)] p-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              className="w-full rounded-lg px-2 py-2 text-xs font-medium text-[var(--primary-text)] hover:bg-[var(--surface-secondary)]"
            >
              {t('app.viewAllReminders')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
