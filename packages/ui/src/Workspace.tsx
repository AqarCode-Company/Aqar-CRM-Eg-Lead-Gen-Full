import React, { useCallback, useEffect, useId, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Settings } from 'lucide-react';
import { cn, formatAppError } from '@aqar/shared-utils';
import { useOptionalI18n } from '@aqar/i18n';
import { Form } from './Form';
import { Alert, Page, Stat } from './Layout';
import { Button, ConfirmationDialog, Dialog, ErrorState, LoadingState } from './Primitives';

/**
 * The regions of a workspace screen, in the order a reader meets them.
 *
 *   PageHeader      what this screen is, and its one primary action
 *   SummaryGrid     the figures that tell the reader where things stand
 *   FilterCard      search, filters and sort, with the filters in force under them
 *   DataCard        the table, the list or the board
 *   DataPagination  where in the list the reader is
 *
 * Every region is its own card on the canvas and none of them holds another: the page stack puts
 * the one page gap between them. A screen leaves out a region it has no use for, and never changes
 * the order or wraps the set in a card of its own. That is what lets a reader who learned one list
 * use every other one.
 *
 * All of this is presentational. A screen owns its data, its words and its handlers.
 */

type IconComponent = React.ComponentType<{ className?: string }>;

// =============================================================================
// Summary
// =============================================================================

/**
 * The summary row. The tracks fit the number of cards given, so three figures fill the row as
 * three cards rather than leaving an empty fourth track.
 */
export function SummaryGrid({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <div className="crm-summary-grid" role={label ? 'group' : undefined} aria-label={label}>
      {children}
    </div>
  );
}

/** One figure of the summary row: `Stat`, with room for an icon. */
export const SummaryCard = Stat;

// =============================================================================
// Search, filters, sort
// =============================================================================

export function FilterCard({
  search,
  children,
  actions,
  active,
  label,
}: {
  /** The search field. It takes the wide track and comes first. */
  search?: React.ReactNode;
  /** The selects, on equal tracks after the search. */
  children?: React.ReactNode;
  /** Controls that belong to the list rather than to a filter: a view switch, a sort, an export. */
  actions?: React.ReactNode;
  /** The filters in force, usually an `ActiveFilterBar`. */
  active?: React.ReactNode;
  label?: string;
}) {
  const { t } = useOptionalI18n();
  return (
    <section className="crm-card crm-filter-card" aria-label={label ?? t('common.filter')}>
      <div className="crm-filter-row">
        {search && <div className="crm-filter-row-search">{search}</div>}
        {children}
        {actions && <div className="crm-filter-row-actions">{actions}</div>}
      </div>
      {active}
    </section>
  );
}

// =============================================================================
// Data
// =============================================================================

/**
 * The card the records live in, with its loading, failed and empty states in the same place on
 * every screen. `flush` (the default) lets a table or a record list reach the card's edges.
 */
export function DataCard({
  title,
  description,
  count,
  actions,
  loading = false,
  loadingRows = 6,
  error,
  onRetry,
  empty,
  footer,
  flush = true,
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** How many records the card is about, beside its title. */
  count?: React.ReactNode;
  actions?: React.ReactNode;
  loading?: boolean;
  loadingRows?: number;
  error?: string | null;
  onRetry?: () => void;
  /** What to show instead of the records: pass it only when there are none. */
  empty?: React.ReactNode;
  /** A row under the records that belongs to them, such as the field that adds one. */
  footer?: React.ReactNode;
  flush?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const headingId = useId();
  const quiet = Boolean(error) || loading || Boolean(empty);
  return (
    <section
      className={cn('crm-card crm-data-card', className)}
      aria-labelledby={title ? headingId : undefined}
      aria-busy={loading || undefined}
      data-flush={flush && !quiet ? 'true' : undefined}
    >
      {(title || actions) && (
        <CardHeading id={headingId} title={title} description={description} count={count} actions={actions} />
      )}
      <div className="crm-data-card-body">
        {error ? <ErrorState message={error} onRetry={onRetry} /> : loading ? <LoadingState rows={loadingRows} /> : (empty || children)}
      </div>
      {footer && <div className="crm-data-card-footer">{footer}</div>}
    </section>
  );
}

/** The heading row every card shares: the title, a line under it, and its controls at the end. */
export function CardHeading({
  id,
  icon: Icon,
  title,
  description,
  count,
  actions,
}: {
  id?: string;
  icon?: IconComponent;
  title?: React.ReactNode;
  description?: React.ReactNode;
  count?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="crm-card-heading">
      <div className="crm-card-heading-text">
        {title && (
          <h2 id={id} className="crm-panel-title">
            {Icon && <Icon className="crm-card-heading-icon" aria-hidden="true" />}
            <span>{title}</span>
            {count !== undefined && count !== null && <span className="crm-card-heading-count">{count}</span>}
          </h2>
        )}
        {description && <p className="crm-card-heading-note">{description}</p>}
      </div>
      {actions && <div className="crm-page-actions">{actions}</div>}
    </div>
  );
}

/** A titled card for a section of a page: a form, a set of facts, a short list. */
export function SectionCard({
  icon,
  title,
  description,
  count,
  actions,
  className,
  children,
  ...rest
}: {
  icon?: IconComponent;
  title?: React.ReactNode;
  description?: React.ReactNode;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, 'title'>) {
  const headingId = useId();
  return (
    <section
      {...rest}
      className={cn('crm-card crm-panel', className)}
      aria-labelledby={title ? headingId : undefined}
    >
      {(title || actions) && (
        <CardHeading id={headingId} icon={icon} title={title} description={description} count={count} actions={actions} />
      )}
      {children}
    </section>
  );
}

// =============================================================================
// Record lists
// =============================================================================

/** Records that are a title, a line of detail and a state: a table would be mostly empty cells. */
export function RecordList({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <ul className="crm-record-list" aria-label={label}>
      {children}
    </ul>
  );
}

export function RecordItem({
  title,
  detail,
  status,
  actions,
  children,
  selected,
}: {
  /** The record's name, usually its link. */
  title: React.ReactNode;
  detail?: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  /** Anything that needs the full width under the row. */
  children?: React.ReactNode;
  selected?: boolean;
}) {
  return (
    <li className="crm-record-item" data-selected={selected ? 'true' : undefined}>
      <div className="crm-record-item-main">
        <div className="crm-record-item-text">
          <div className="crm-record-item-title">{title}</div>
          {detail && <div className="crm-record-item-detail">{detail}</div>}
        </div>
        {(status || actions) && (
          <div className="crm-record-item-end">
            {status}
            {actions}
          </div>
        )}
      </div>
      {children}
    </li>
  );
}

// =============================================================================
// Ways into the app
// =============================================================================

/** The grid of destinations on an application's home. */
export function LaunchGrid({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <nav className="crm-launch-grid" aria-label={label}>
      {children}
    </nav>
  );
}

/** One destination: a real link, so it can be opened in a new tab and copied. */
export function LaunchCard({
  icon: Icon,
  title,
  description,
  href,
  linkComponent: LinkComponent = 'a',
}: {
  icon: IconComponent;
  title: React.ReactNode;
  description?: React.ReactNode;
  href: string;
  linkComponent?: React.ElementType;
}) {
  return (
    <LinkComponent href={href} className="crm-card crm-launch-card">
      <span className="crm-icon-tile" aria-hidden="true">
        <Icon />
      </span>
      <span className="crm-launch-card-text">
        <span className="crm-launch-card-title">{title}</span>
        {description && <span className="crm-launch-card-note">{description}</span>}
      </span>
      <ChevronRight className="crm-launch-card-arrow rtl:hidden" aria-hidden="true" />
      <ChevronLeft className="crm-launch-card-arrow ltr:hidden" aria-hidden="true" />
    </LinkComponent>
  );
}

/**
 * Where the reader is in a job of several steps. On a phone only the current step keeps its name,
 * so five steps stay one line instead of pushing the work under the fold.
 */
export function StepList({ steps, current, label }: { steps: string[]; current: number; label: string }) {
  return (
    <ol className="crm-card crm-steps" aria-label={label}>
      {steps.map((step, index) => {
        const state = index + 1 === current ? 'current' : index + 1 < current ? 'done' : 'next';
        return (
          <li key={step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="crm-steps-mark" aria-hidden="true">
              {state === 'done' ? <Check /> : index + 1}
            </span>
            <span className="crm-steps-name">{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

// =============================================================================
// Whole-screen states
// =============================================================================

/** The screen shown when the deployment has no sign-in configured. */
export function SetupNotice({ title, body }: { title: string; body: string }) {
  return (
    <section className="crm-card crm-empty">
      <span className="crm-icon-tile" aria-hidden="true">
        <Settings />
      </span>
      <h1 className="crm-empty-title">{title}</h1>
      <p>{body}</p>
    </section>
  );
}

// =============================================================================
// Paging a list the screen already holds
// =============================================================================

/**
 * Pages a list that is already in memory, for `DataPagination`. The page falls back to the last
 * one that exists, so narrowing a filter never leaves the reader on an empty page.
 */
export function usePagedList<T>(items: readonly T[], initialSize = 15, resetKey: unknown = null) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialSize);
  useEffect(() => setPage(1), [resetKey]);
  const lastPage = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, lastPage);
  return {
    rows: items.slice((current - 1) * pageSize, current * pageSize),
    pagination: {
      page: current,
      pageSize,
      totalItems: items.length,
      onPageChange: setPage,
      onPageSizeChange: (size: number) => {
        setPageSize(size);
        setPage(1);
      },
    },
  };
}

/**
 * The last card of a list the server pages by cursor, where no total is known: how many records are
 * on screen, and the button that brings the next ones. It sits where `DataPagination` sits.
 */
export function LoadMoreCard({
  shown,
  hasMore,
  loading = false,
  onMore,
  label,
}: {
  shown: number;
  hasMore: boolean;
  loading?: boolean;
  onMore: () => void;
  /** The button's words, when the screen has its own. */
  label?: string;
}) {
  const { locale } = useOptionalI18n();
  const ar = locale === 'ar';
  return (
    <nav className="crm-card crm-data-pagination" aria-label={ar ? 'باقي القائمة' : 'Rest of the list'}>
      <span className="font-mono-tech tabular-nums">
        {ar ? `معروض ${shown}` : `Showing ${shown}`}
        {!hasMore && (ar ? '، ودي آخر القائمة' : ', the end of the list')}
      </span>
      {hasMore && (
        <Button type="button" variant="secondary" size="sm" loading={loading} disabled={loading} onClick={onMore}>
          {label ?? (ar ? 'تحميل المزيد' : 'Load more')}
        </Button>
      )}
    </nav>
  );
}

// =============================================================================
// Adding and editing a record
// =============================================================================

/**
 * The dialog a record is created or edited in, so a list page opens on its list and not on a form.
 *
 * It stays open until the write lands: a refused save shows its reason beside the fields, with
 * everything the reader typed still there. `onSubmit` throws to keep it open and resolves to close it.
 */
export function FormDialog({
  open,
  onClose,
  title,
  subtitle,
  submitLabel,
  submitDisabled = false,
  onSubmit,
  maxWidthClass,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  submitLabel: string;
  submitDisabled?: boolean;
  onSubmit: () => void | Promise<unknown>;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  const { t, locale } = useOptionalI18n();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
      onClose();
    } catch (failure) {
      setError(formatAppError(failure, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      closeLabel={t('common.close')}
      maxWidthClass={maxWidthClass}
      footer={
        <div className="crm-row" data-justify="end">
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} size="sm" loading={busy} disabled={submitDisabled}>
            {submitLabel}
          </Button>
        </div>
      }
    >
      <Form id={formId} className="crm-stack" data-space="loose" onSubmit={(event) => void submit(event)}>
        {children}
        {error && <Alert tone="error">{error}</Alert>}
      </Form>
    </Dialog>
  );
}

interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
}

/**
 * Asks before a step that cannot be taken back, in the app's own dialog instead of the browser's.
 * `confirm` resolves to the answer, so a handler reads as it did with `window.confirm`; render
 * `confirmation` once, anywhere in the screen.
 */
export function useConfirm() {
  const { t } = useOptionalI18n();
  const [request, setRequest] = useState<(ConfirmRequest & { answer: (yes: boolean) => void }) | null>(null);
  const confirm = useCallback(
    (next: ConfirmRequest) => new Promise<boolean>((resolve) => setRequest({ ...next, answer: resolve })),
    [],
  );
  const settle = (yes: boolean) => {
    request?.answer(yes);
    setRequest(null);
  };
  const confirmation = (
    <ConfirmationDialog
      open={request !== null}
      onClose={() => settle(false)}
      onConfirm={() => settle(true)}
      title={request?.title ?? ''}
      description={request?.description ?? ''}
      confirmLabel={request?.confirmLabel ?? ''}
      cancelLabel={t('common.cancel')}
      danger={request?.danger ?? true}
    />
  );
  return { confirm, confirmation };
}

/** Label and value pairs in the shared tracks: the facts of a record or of a workspace. */
export function FactsGrid({ items }: { items: Array<{ label: React.ReactNode; value: React.ReactNode }> }) {
  return (
    <dl className="crm-facts-grid">
      {items.map((item, index) => (
        <div key={index}>
          <dt>{item.label}</dt>
          <dd>
            <bdi>{item.value}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One line of a priced summary: its label at the start, its figure at the end. */
export function SummaryLine({ label, value, total = false }: { label: React.ReactNode; value: React.ReactNode; total?: boolean }) {
  return (
    <div className="crm-summary-line" data-total={total ? 'true' : undefined}>
      <span>{label}</span>
      <bdi className="tabular-nums">{value}</bdi>
    </div>
  );
}

/** A wide column and a narrow one beside it: the record, and what surrounds it. */
export function SplitLayout({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="crm-split">
      <div className="crm-split-column">{main}</div>
      <aside className="crm-split-column">{aside}</aside>
    </div>
  );
}

/**
 * An application's home: what stands where, the ways in, then the workspace's own facts. Every
 * application passes its words, figures and destinations, and none of them lays the page out.
 */
export function WorkspaceHome({
  title,
  subtitle,
  notice,
  summary,
  destinationsLabel,
  destinations,
  facts,
  linkComponent,
}: {
  title: string;
  subtitle: string;
  notice?: string | null;
  summary?: Array<{ label: string; value: React.ReactNode; icon: IconComponent; tone?: 'success' | 'warning' | 'error' | 'info' }>;
  destinationsLabel: string;
  destinations: Array<{ href: string; title: string; description?: string; icon: IconComponent }>;
  facts?: { title: string; items: Array<{ label: string; value: string }> };
  linkComponent?: React.ElementType;
}) {
  return (
    <Page title={title} subtitle={subtitle}>
      {notice && <Alert tone="info">{notice}</Alert>}
      {summary && summary.length > 0 && (
        <SummaryGrid label={title}>
          {summary.map((item) => (
            <SummaryCard key={item.label} {...item} />
          ))}
        </SummaryGrid>
      )}
      <LaunchGrid label={destinationsLabel}>
        {destinations.map((item) => (
          <LaunchCard key={item.href} {...item} linkComponent={linkComponent} />
        ))}
      </LaunchGrid>
      {facts && (
        <SectionCard title={facts.title}>
          <FactsGrid items={facts.items} />
        </SectionCard>
      )}
    </Page>
  );
}

/**
 * The records a home counts. The figures are a convenience beside the ways in, so a read that
 * fails leaves them as a dash and never takes the home away.
 */
export function useHomeFigures<T>(load: () => Promise<T>): T | null {
  const [figures, setFigures] = useState<T | null>(null);
  useEffect(() => {
    let active = true;
    load().then(
      (next) => {
        if (active) setFigures(next);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [load]);
  return figures;
}
